import { ChatGroq } from '@langchain/groq';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { pineconeIndex } from '../config/pinecone.js';
import { env } from '../config/env.js';
import { appendMedicalDisclaimer } from '../utils/medicalDisclaimer.js';
import logger from '../utils/logger.js';
import Groq from 'groq-sdk';
import Booking from '../models/Booking.model.js';
import Report from '../models/Report.model.js';
import { retryWithBackoff } from '../utils/retry.js';


// Define OpenAI-compatible tools schema
const tools = [
  {
    type: 'function' as const,
    function: {
      name: 'list_my_reports',
      description: 'Retrieve a list of all diagnostic reports uploaded for this patient, including report IDs, upload dates, and tests included. Use when asked how many reports the patient has, or to find specific report IDs.',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_my_bookings',
      description: 'Retrieve a list of all scheduled bookings (home sampling or lab visits) for this patient, including booking IDs, statuses, final amounts, scheduled dates/times, and tests. Use when asked about bookings this month, status of bookings, or booking details.',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_booking_status',
      description: 'Retrieve details of a specific booking by ID, including status, scheduled time, amount, address, and assigned technician/phlebotomist.',
      parameters: {
        type: 'object',
        properties: {
          bookingId: {
            type: 'string',
            description: 'The unique 24-character hexadecimal ID of the booking.'
          }
        },
        required: ['bookingId']
      }
    }
  },

  {
    type: 'function' as const,
    function: {
      name: 'search_knowledge_base',
      description: 'Search the patient\'s uploaded medical laboratory reports for biomarker results, medical findings, reference ranges, and context. Can search a specific report by reportId or bookingId, or search all patient reports.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The query to search the medical reports for.'
          },
          reportId: {
            type: 'string',
            description: 'Optional. The unique ID of a specific report to restrict the search to.'
          },
          bookingId: {
            type: 'string',
            description: 'Optional. The unique booking ID linked to the report to restrict the search to.'
          }
        },
        required: ['query']
      }
    }
  }
];

// Helper Tool: list_my_reports
async function listMyReportsTool(patientId: string): Promise<string> {
  try {
    const reports = await Report.find({ patientId })
      .populate('bookingId', 'tests')
      .sort({ createdAt: -1 });
    const data = reports.map((r: any) => {
      const booking = r.bookingId;
      const testNames = booking?.tests ? booking.tests.map((t: any) => t.name).join(', ') : 'Unknown Test';
      return {
        reportId: r._id,
        bookingId: r.bookingId?._id || r.bookingId,
        uploadDate: r.createdAt,
        tests: testNames,
      };
    });
    return JSON.stringify(data);
  } catch (err: any) {
    return `Error listing reports: ${err.message}`;
  }
}

// Helper Tool: list_my_bookings
async function listMyBookingsTool(patientId: string): Promise<string> {
  try {
    const bookings = await Booking.find({ patientId }).sort({ createdAt: -1 });
    const data = bookings.map((b: any) => {
      const testNames = b.tests ? b.tests.map((t: any) => t.name).join(', ') : 'Unknown Test';
      return {
        bookingId: b._id,
        status: b.status,
        finalAmount: b.finalAmount,
        scheduledAt: b.homeSampling?.scheduledAt || 'Lab Visit (No schedule)',
        tests: testNames,
        createdAt: b.createdAt,
      };
    });
    return JSON.stringify(data);
  } catch (err: any) {
    return `Error listing bookings: ${err.message}`;
  }
}

// Helper Tool: get_booking_status
async function getBookingStatusTool(bookingId: string, patientId: string): Promise<string> {
  try {
    const booking = await Booking.findById(bookingId)
      .populate('patientId', 'name email phone')
      .populate('homeSampling.assignedStaffId', 'name email phone');
    if (!booking) {
      return `Error: Booking ${bookingId} not found.`;
    }
    const patientIdStr = (booking.patientId._id || booking.patientId).toString();
    if (patientIdStr !== patientId) {
      return `Error: Booking not found or access denied.`;
    }
    const testNames = booking.tests && Array.isArray(booking.tests) ? booking.tests.map((t: any) => t.name || t).join(', ') : 'Unknown Tests';
    
    return JSON.stringify({
      id: booking._id,
      status: booking.status,
      finalAmount: booking.finalAmount,
      homeSampling: booking.homeSampling?.requested ? {
        scheduledAt: booking.homeSampling.scheduledAt,
        address: booking.homeSampling.address || `${booking.homeSampling.streetAddress}, ${booking.homeSampling.city}`,
        staffName: (booking.homeSampling.assignedStaffId as any)?.name || 'Unassigned',
      } : 'No home sampling requested (Lab Visit)',
      createdAt: booking.createdAt,
    });
  } catch (err: any) {
    return `Error retrieving booking status: ${err.message}`;
  }
}


// Helper Tool: search_knowledge_base
async function searchKnowledgeBaseTool(
  query: string,
  patientId: string,
  reportId?: string,
  bookingId?: string
): Promise<string> {
  try {
    let targetReportId = reportId;

    if (bookingId && !targetReportId) {
      const report = await Report.findOne({ bookingId });
      if (!report) {
        return `Error: No medical report found for booking ${bookingId}.`;
      }
      targetReportId = report._id.toString();
    }

    const namespaceKey = `patient_${patientId}`;
    const stats = await pineconeIndex.describeIndexStats();
    
    if (!stats.namespaces || !stats.namespaces[namespaceKey] || stats.namespaces[namespaceKey].recordCount === 0) {
      return "No medical reports have been uploaded or vectorized for this patient yet.";
    }

    const embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey: env.GEMINI_API_KEY,
      modelName: 'gemini-embedding-2',
    });

    const queryVector = await embeddings.embedQuery(query);
    const namespace = pineconeIndex.namespace(namespaceKey);

    const filter: any = {};
    if (targetReportId) {
      filter.reportId = { $eq: targetReportId };
    }

    const queryResponse = await namespace.query({
      vector: queryVector,
      topK: 7,
      filter: Object.keys(filter).length > 0 ? filter : undefined,
      includeMetadata: true,
    });

    const matches = queryResponse.matches || [];
    const chunks = matches
      .map((m) => {
        const text = m.metadata?.text || '';
        const repId = m.metadata?.reportId || 'unknown';
        return `[Report ID: ${repId}] ${text}`;
      })
      .filter(Boolean);

    if (chunks.length === 0) {
      return "No relevant medical context found in the uploaded reports.";
    }

    // Ground the AI in Database Truth: retrieve official report metadata
    const uniqueReportIds = Array.from(new Set(matches.map(m => m.metadata?.reportId).filter(Boolean) as string[]));
    let metadataHeader = '';
    
    if (uniqueReportIds.length > 0) {
      try {
        const reportDocs = await Report.find({ _id: { $in: uniqueReportIds } })
          .populate('patientId', 'name email')
          .populate('bookingId', 'tests');

        metadataHeader = `=== RETRIEVED REPORTS OFFICIAL METADATA (DATABASE TRUTH) ===\n`;
        for (const doc of reportDocs) {
          const patientName = (doc.patientId as any)?.name || 'Unknown';
          const tests = doc.bookingId && (doc.bookingId as any).tests 
            ? (doc.bookingId as any).tests.map((t: any) => t.name).join(', ') 
            : doc.tags?.join(', ') || 'Unknown';

          metadataHeader += `[Report ID: ${doc._id}]
Patient Account Name: ${patientName}
Official Uploaded Date: ${doc.createdAt}
Official Tests Covered: ${tests}
Linked Booking ID: ${doc.bookingId?._id || 'None'}\n\n`;
        }
        metadataHeader += `===========================================================\n\n`;
      } catch (dbErr) {
        logger.error('Error fetching report metadata header:', dbErr);
      }
    }

    return metadataHeader + chunks.join('\n\n');
  } catch (err: any) {
    return `Error searching knowledge base: ${err.message}`;
  }
}

export const aiAssistantService = {
  /**
   * Vectorize report text content and upsert into Pinecone
   * under the patient's namespace, deleting any previous vectors for this report.
   */
  async upsertReportVectors(patientId: string, reportId: string, textContent: string): Promise<number> {
    try {
      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 500,
        chunkOverlap: 50,
      });

      const chunks = await splitter.splitText(textContent);
      const cleanChunks = chunks.map((c: string) => c.trim()).filter((c: string) => c.length > 0);
      if (cleanChunks.length === 0) {
        return 0;
      }

      const embeddings = new GoogleGenerativeAIEmbeddings({
        apiKey: env.GEMINI_API_KEY,
        modelName: 'gemini-embedding-2',
      });

      const embeddedChunks = await retryWithBackoff(
        () => embeddings.embedDocuments(cleanChunks),
        {
          retries: 3,
          delay: 1000,
          retryOn: (err: any) => {
            const msg = (err.message || '').toLowerCase();
            return msg.includes('fetch') || msg.includes('network') || msg.includes('rate limit') || msg.includes('timeout') || err.status === 429;
          }
        }
      );

      const namespaceName = `patient_${patientId}`;
      const namespace = pineconeIndex.namespace(namespaceName);

      // Check if the namespace exists in Pinecone before trying to delete from it to avoid warnings
      const stats = await retryWithBackoff(
        () => pineconeIndex.describeIndexStats(),
        {
          retries: 3,
          delay: 1000,
          retryOn: (err: any) => {
            const name = err.name || '';
            const msg = (err.message || '').toLowerCase();
            return name.includes('PineconeConnectionError') || msg.includes('pinecone') || msg.includes('fetch');
          }
        }
      ).catch(() => null);

      const namespaceExists = stats?.namespaces && stats.namespaces[namespaceName] && stats.namespaces[namespaceName].recordCount > 0;

      if (namespaceExists) {
        // Delete existing vectors for this specific reportId in the patient's namespace
        try {
          await retryWithBackoff(
            () => namespace.deleteMany({
              filter: { reportId: { $eq: reportId } },
            }),
            {
              retries: 3,
              delay: 1000,
              retryOn: (err: any) => {
                const name = err.name || '';
                const msg = (err.message || '').toLowerCase();
                return name.includes('PineconeConnectionError') || msg.includes('pinecone') || msg.includes('fetch');
              }
            }
          );
        } catch (deleteErr: any) {
          logger.warn('Pinecone deleteMany warning (possibly empty namespace):', deleteErr.message);
        }
      }

      const vectors = cleanChunks.map((chunk: string, i: number) => ({
        id: `${reportId}_chunk_${i}`,
        values: embeddedChunks[i],
        metadata: {
          reportId,
          chunkIndex: i,
          patientId,
          text: chunk,
        },
      }));

      // Upsert new vectors
      await retryWithBackoff(
        () => namespace.upsert(vectors),
        {
          retries: 3,
          delay: 1000,
          retryOn: (err: any) => {
            const name = err.name || '';
            const msg = (err.message || '').toLowerCase();
            return name.includes('PineconeConnectionError') || msg.includes('pinecone') || msg.includes('fetch');
          }
        }
      );

      return vectors.length;
    } catch (err: any) {
      logger.error('Error in upsertReportVectors:', err);
      throw new Error(`Failed to vectorize report: ${err.message}`);
    }
  },

  /**
   * Generate a plain-language summary of the report text content using Groq.
   */
  async generateSummary(textContent: string): Promise<string> {
    try {
      const chat = new ChatGroq({
        apiKey: env.GROQ_API_KEY,
        model: env.GROQ_MODEL_ID,
      });

      const response = await retryWithBackoff<any>(
        () => (chat as any).invoke([
          {
            role: 'system',
            content: 'You are a medical assistant. Summarize the following lab report in plain language that a non-medical patient can understand. Focus on key findings, any values outside normal ranges, and what they might generally indicate. Be concise (3-5 sentences).',
          },
          {
            role: 'user',
            content: textContent,
          },
        ]),
        {
          retries: 3,
          delay: 1000,
          retryOn: (err: any) => {
            const msg = (err.message || '').toLowerCase();
            return msg.includes('rate limit') || msg.includes('fetch') || msg.includes('network') || msg.includes('timeout') || err.status === 429;
          }
        }
      );

      const summary = String(response.content).trim();
      return appendMedicalDisclaimer(summary);
    } catch (err: any) {
      logger.error('Error in generateSummary:', err);
      throw new Error(`Failed to generate summary: ${err.message}`);
    }
  },

  /**
   * Run the dual-context RAG query and return Groq chat stream
   */
  async chatWithAssistant(
    patientId: string,
    reportId: string,
    userMessage: string,
    chatHistory: { role: 'user' | 'assistant'; content: string }[]
  ): Promise<{ fallback: boolean; stream?: any; fallbackMessage?: string }> {
    try {
      // 1. Check if patient has any vectorized records in namespace
      const stats = await pineconeIndex.describeIndexStats();
      const namespaceKey = `patient_${patientId}`;
      
      if (!stats.namespaces || !stats.namespaces[namespaceKey] || stats.namespaces[namespaceKey].recordCount === 0) {
        return {
          fallback: true,
          fallbackMessage: "I don't have any uploaded reports for you yet. Please check back after your test results are ready.",
        };
      }

      // 2. Embed user query message
      const embeddings = new GoogleGenerativeAIEmbeddings({
        apiKey: env.GEMINI_API_KEY,
        modelName: 'gemini-embedding-2',
      });

      const queryVector = await embeddings.embedQuery(userMessage);
      const namespace = pineconeIndex.namespace(namespaceKey);

      // 3. Query Pinecone (Dual Query)
      // Primary: current reportId
      const primaryResponse = await namespace.query({
        vector: queryVector,
        topK: 5,
        filter: { reportId: { $eq: reportId } },
        includeMetadata: true,
      });

      // Secondary: other reports
      const secondaryResponse = await namespace.query({
        vector: queryVector,
        topK: 3,
        filter: { reportId: { $ne: reportId } },
        includeMetadata: true,
      });

      // 4. Build Context
      const primaryChunks = (primaryResponse.matches || [])
        .map((m) => m.metadata?.text)
        .filter(Boolean) as string[];

      const secondaryChunks = (secondaryResponse.matches || [])
        .map((m) => m.metadata?.text)
        .filter(Boolean) as string[];

      const primaryContextText = primaryChunks.length > 0
        ? primaryChunks.join('\n\n')
        : 'No relevant information found in the current report.';

      const secondaryContextText = secondaryChunks.length > 0
        ? secondaryChunks.join('\n\n')
        : 'No past reports or comparison data available.';

      const systemMessage = `You are LabLink AI, a medical assistant. Answer questions based primarily on the CURRENT REPORT context below. Secondary context from past reports is provided for comparison only.
Be concise, clear, and empathetic. Do not speculate beyond the data provided.

Use the following formatting guidelines to ensure the output is well-structured and highly readable:
- Use H3 headers (###) for main section titles. Do NOT use H1 (#) or H2 (##) headers.
- For biomarker results or test parameter lists, use bullet points with a bold prefix identifier (e.g., "**Fasting Glucose**: 168 mg/dL").
- Wrap any abnormal results, critical warning alerts, or pathology recommendations in a blockquote (>) to visually isolate and highlight them.
- If asked to compare results/values or show details regarding any report, format the response or comparison in a clear Markdown table.
- Do NOT include any medical disclaimers, advice disclaimers, or warnings about consulting doctors in your response, as the system automatically appends the official disclaimer at the end of the text. Any disclaimer you output will result in an ugly double-disclaimer error.

=== CURRENT REPORT CONTEXT ===
${primaryContextText}

=== PAST REPORTS (for comparison) ===
${secondaryContextText}`;

      // 5. Construct conversation payload
      const formattedHistory = chatHistory.map((msg) => {
        let content = msg.content;
        if (msg.role === 'assistant') {
          content = content.split('\n\n---\n')[0];
        }
        return {
          role: msg.role === 'user' ? 'user' as const : 'assistant' as const,
          content,
        };
      });

      const messages = [
        { role: 'system' as const, content: systemMessage },
        ...formattedHistory,
        { role: 'user' as const, content: userMessage },
      ];

      // 6. Request streaming answer from Groq
      const chat = new ChatGroq({
        apiKey: env.GROQ_API_KEY,
        model: env.GROQ_MODEL_ID,
      });

      const stream = await (chat as any).stream(messages);

      return {
        fallback: false,
        stream,
      };
    } catch (err: any) {
      logger.error('Error in chatWithAssistant:', err);
      throw new Error(`Failed to complete chat query: ${err.message}`);
    }
  },

  /**
   * Run the general AI assistant query and return Groq chat stream and referenced report IDs
   */
  async chatWithGeneralAssistant(
    patientId: string,
    userMessage: string,
    chatHistory: { role: 'user' | 'assistant'; content: string }[],
    reportsCatalog: string
  ): Promise<{ fallback: boolean; generator: any; fallbackMessage?: string }> {
    try {
      const generator = async function* () {
        const groq = new Groq({ apiKey: env.GROQ_API_KEY });
        let loopCount = 0;
        const maxLoops = 4;
        const referencedReportIds = new Set<string>();

        const systemMessage = `You are LabLink AI, a generalized medical chatbot. You can answer general health, wellness, and medical questions using your built-in knowledge.
Additionally, you have access to read-only tools to look up the patient's reports list, check report contents via vector search, and look up booking status or scheduling slots.
Answer questions based on user query and any tools you invoke.
Be concise, clear, and empathetic. Do not speculate beyond the data provided.

Use the following formatting guidelines to ensure the output is well-structured and highly readable:
- Use H3 headers (###) for main section titles. Do NOT use H1 (#) or H2 (##) headers.
- For biomarker results or test parameter lists, use bullet points with a bold prefix identifier (e.g., "**Fasting Glucose**: 168 mg/dL").
- Wrap any abnormal results, critical warning alerts, or pathology recommendations in a blockquote (>) to visually isolate and highlight them.
- If asked to compare results/values or show details regarding any report, format the response or comparison in a clear Markdown table.
- Do NOT include any medical disclaimers, advice disclaimers, or warnings about consulting doctors in your response, as the system automatically appends the official disclaimer at the end of the text. Any disclaimer you output will result in an ugly double-disclaimer error.

=== PATIENT REPORTS CATALOG ===
${reportsCatalog || 'No reports found in catalog.'}`;

        // Construct conversation payload
        const formattedHistory = chatHistory.map((msg) => {
          let content = msg.content;
          if (msg.role === 'assistant') {
            content = content.split('\n\n---\n')[0];
          }
          return {
            role: msg.role === 'user' ? 'user' as const : 'assistant' as const,
            content,
          };
        });

        const messages: any[] = [
          { role: 'system', content: systemMessage },
          ...formattedHistory,
          { role: 'user', content: userMessage },
        ];

        while (loopCount < maxLoops) {
          loopCount++;
          const response = await groq.chat.completions.create({
            model: env.GROQ_MODEL_ID,
            messages,
            tools,
            tool_choice: 'auto',
          });

          const choice = response.choices[0];
          const assistantMessage = choice?.message;
          if (!assistantMessage) {
            throw new Error('Groq returned an empty response.');
          }

          if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
            messages.push(assistantMessage);
            for (const toolCall of assistantMessage.tool_calls) {
              const { name, arguments: argsStr } = toolCall.function;
              const args = JSON.parse(argsStr);

              let resultStr = '';
              try {
                if (name === 'list_my_reports') {
                  resultStr = await listMyReportsTool(patientId);
                } else if (name === 'list_my_bookings') {
                  resultStr = await listMyBookingsTool(patientId);
                } else if (name === 'get_booking_status') {
                  resultStr = await getBookingStatusTool(args.bookingId, patientId);

                } else if (name === 'search_knowledge_base') {
                  resultStr = await searchKnowledgeBaseTool(args.query, patientId, args.reportId, args.bookingId);
                  
                  // Extract referenced report IDs for citations
                  const reportIdRegex = /\[Report ID:\s*([a-f\d]{24})\]/g;
                  let match;
                  while ((match = reportIdRegex.exec(resultStr)) !== null) {
                    if (match[1]) {
                      referencedReportIds.add(match[1]);
                    }
                  }
                  if (args.reportId) {
                    referencedReportIds.add(args.reportId);
                  }
                  if (args.bookingId) {
                    const report = await Report.findOne({ bookingId: args.bookingId });
                    if (report) {
                      referencedReportIds.add(report._id.toString());
                    }
                  }
                } else {
                  resultStr = `Error: Tool ${name} not found.`;
                }
              } catch (toolErr: any) {
                resultStr = JSON.stringify({ success: false, error: toolErr.message || toolErr });
              }

              messages.push({
                role: 'tool',
                tool_call_id: toolCall.id,
                content: resultStr,
              });
            }
          } else {
            // Yield the final response directly (simulating streaming chunk by chunk)
            if (assistantMessage.content) {
              const text = assistantMessage.content;
              const chunkSize = 4;
              for (let i = 0; i < text.length; i += chunkSize) {
                yield { type: 'token', content: text.substring(i, i + chunkSize) };
                await new Promise((resolve) => setTimeout(resolve, 3));
              }
            }

            if (referencedReportIds.size > 0) {
              yield { type: 'citations', data: Array.from(referencedReportIds) };
            }
            return;
          }
        }
      };

      return {
        fallback: false,
        generator: generator(),
      };
    } catch (err: any) {
      logger.error('Error in chatWithGeneralAssistant:', err);
      throw new Error(`Failed to complete general chat query: ${err.message}`);
    }
  },

  /**
   * Automatically generate a concise, 3-5 word title for the chat session using Groq.
   */
  async generateSessionTitle(userMessage: string, assistantResponse: string): Promise<string> {
    try {
      const chat = new ChatGroq({
        apiKey: env.GROQ_API_KEY,
        model: env.GROQ_MODEL_ID,
      });

      const response = await (chat as any).invoke([
        {
          role: 'system',
          content: 'You are a helpful assistant. Generate a concise, relevant title (3 to 5 words max) for a medical chat session based on the user\'s first message and the assistant\'s response. Do NOT use quotes, punctuation, or extra words. Output ONLY the title itself.',
        },
        {
          role: 'user',
          content: `User first message: "${userMessage}"\nAssistant response: "${assistantResponse}"`,
        },
      ]);

      const title = String(response.content).trim().replace(/^["']|["']$/g, '');
      return title || 'Medical Chat';
    } catch (err: any) {
      logger.warn('Failed to generate session title, using fallback:', err);
      return 'Medical Chat';
    }
  },
};
