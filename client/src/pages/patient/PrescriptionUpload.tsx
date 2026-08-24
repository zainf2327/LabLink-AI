import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload,
  CheckCircle,
  AlertCircle,
  Loader,
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  ShoppingCart,
  Trash2,
  AlertTriangle
} from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { prescriptionService } from '../../services/prescription.service';
import type { PrescriptionParseResult } from '../../services/prescription.service';
import { useCartStore } from '../../store/useCartStore';
import { useToast } from '../../components/Toast';

export const PrescriptionUpload: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { addItem, clearCart } = useCartStore();

  // State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<PrescriptionParseResult | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);

  // File Handlers
  const handleFileChange = (file: File) => {
    const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      toast.error('Only PDF or image files (PNG, JPG, JPEG, WEBP) are supported.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10MB limit.');
      return;
    }

    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    } else {
      setPreviewUrl(null); // PDF preview is represented as an icon
    }
    setResult(null); // Clear previous results on file change
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  };

  const onDragLeave = () => {
    setDragActive(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Perform Scan via Backend API
  const handleScan = async () => {
    if (!selectedFile) return;
    setScanning(true);
    try {
      const res = await prescriptionService.parsePrescription(selectedFile);
      if (res.success && res.data) {
        setResult(res.data);
      } else {
        toast.error('Failed to parse prescription.');
      }
    } catch (err: unknown) {
      console.error('OCR Error:', err);
      const errMsg = err instanceof Error ? err.message : 'Error processing prescription';
      const axiosErrorMsg = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(axiosErrorMsg || errMsg);
    } finally {
      setScanning(false);
    }
  };

  // Handle Cart Addition and Checkout Redirect
  const handleCreateBooking = async () => {
    if (!result) return;
    const matches = result.prescribedTests.filter((t) => t.matchedTestId);
    if (matches.length === 0) {
      toast.warning('No matched tests found to book.');
      return;
    }

    setBookingLoading(true);
    try {
      // Clear cart first for clean insertion
      await clearCart();
      
      // Add each matched test
      for (const match of matches) {
        await addItem({
          _id: match.matchedTestId!,
          name: match.matchedName!,
          price: match.price || 0,
          description: match.reason || '',
          type: 'lab',
          categoryId: '',
          duration: '24 hours',
          isHomeCollectionAvailable: true,
          isActive: true,
        }, 'test');
      }

      toast.success('Successfully added prescription tests to cart!');
      navigate('/checkout');
    } catch (err) {
      console.error(err);
      toast.error('Failed to add items to cart.');
    } finally {
      setBookingLoading(false);
    }
  };

  const matchedCount = result?.prescribedTests.filter(t => t.matchedTestId).length || 0;

  return (
    <AppLayout pageTitle="AI Prescription Scan">
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="p-2 bg-brand-50 text-brand-500 rounded-xl">
            <Sparkles className="animate-pulse" size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800">AI Prescription Scan</h1>
            <p className="text-xs text-slate-500">Upload your handwritten prescription to instantly match tests and schedule a booking.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Upload and Preview */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-xs space-y-4">
              <h2 className="text-sm font-bold text-slate-800">Upload Prescription</h2>
              
              {!selectedFile ? (
                // Drag & Drop Zone
                <div
                  onDragOver={onDragOver}
                  onDragLeave={onDragLeave}
                  onDrop={onDrop}
                  onClick={triggerFileInput}
                  className={`border-2 border-dashed rounded-xl p-8 text-center flex flex-col items-center justify-center gap-3 cursor-pointer transition-all duration-300 ${
                    dragActive
                      ? 'border-brand-500 bg-brand-50/10'
                      : 'border-slate-350 hover:border-brand-450 hover:bg-slate-55/40'
                  }`}
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={(e) => e.target.files?.[0] && handleFileChange(e.target.files[0])}
                    className="hidden"
                    accept="image/*,application/pdf"
                  />
                  <div className="p-3 bg-brand-50 text-brand-500 rounded-xl">
                    <Upload size={24} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-700">Drag & drop your file here</p>
                    <p className="text-[10px] text-slate-400">Supports PDF, PNG, JPG, JPEG, WEBP up to 10MB</p>
                  </div>
                  <button className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold mt-1">
                    Select File
                  </button>
                </div>
              ) : (
                // File Preview Pane
                <div className="relative border border-slate-200 rounded-xl overflow-hidden bg-slate-50/20 p-2 flex flex-col items-center group">
                  <button
                    onClick={clearSelectedFile}
                    className="absolute top-4 right-4 p-2 bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white rounded-xl transition-all cursor-pointer z-10"
                    title="Remove file"
                  >
                    <Trash2 size={14} />
                  </button>

                  {previewUrl ? (
                    <div className="relative w-full max-h-72 overflow-hidden rounded-lg flex items-center justify-center bg-white/5">
                      <img
                        src={previewUrl}
                        alt="Prescription preview"
                        className="object-contain max-h-72 max-w-full"
                      />
                      {scanning && (
                        // Scanning pulse bar effect
                        <div className="absolute inset-x-0 h-1 bg-brand-500 animate-scanline shadow-[0_0_10px_2px_#3b82f6]"></div>
                      )}
                    </div>
                  ) : (
                    <div className="relative w-full py-16 flex flex-col items-center justify-center gap-2 rounded-lg bg-zinc-50 border border-slate-200">
                      <FileText size={48} className="text-slate-450" />
                      <span className="text-xs text-slate-600 font-bold truncate max-w-xs px-4">
                        {selectedFile.name}
                      </span>
                      <span className="text-[10px] text-slate-500 font-semibold">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • PDF File
                      </span>
                      {scanning && (
                        <div className="absolute inset-x-0 h-1 bg-brand-500 animate-scanline shadow-[0_0_10px_2px_#3b82f6]"></div>
                      )}
                    </div>
                  )}

                  <div className="w-full flex items-center gap-3 mt-4 px-2 pb-2">
                    <button
                      onClick={handleScan}
                      disabled={scanning}
                      className="flex-1 py-2 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white font-bold text-xs transition-all shadow-md shadow-brand-500/10 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {scanning ? <Loader className="animate-spin" size={14} /> : <Sparkles size={14} />}
                      <span>{scanning ? 'Analyzing Handwritings...' : 'Analyze Prescription'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: AI Extraction & Recommendations */}
          <div className="lg:col-span-7 space-y-6">
            {!scanning && !result ? (
              // Empty State Placeholder
              <div className="bg-white border border-slate-200 p-12 text-center rounded-2xl shadow-xs flex flex-col items-center justify-center gap-3">
                <FileText className="text-slate-300" size={48} />
                <h3 className="text-sm font-extrabold text-slate-700 uppercase tracking-wide">Analysis Panel</h3>
                <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                  Upload and scan your prescription file to retrieve real-time diagnostic matches from our database.
                </p>
              </div>
            ) : scanning ? (
              // Loading Scanning State
              <div className="bg-white border border-slate-200 p-12 text-center rounded-2xl shadow-xs flex flex-col items-center justify-center gap-4 animate-pulse">
                <Loader className="animate-spin text-brand-500" size={32} />
                <div className="space-y-1">
                  <h3 className="text-sm font-extrabold text-slate-800 uppercase tracking-wide animate-pulse">Scanning Prescription</h3>
                  <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                    LabLink AI is currently executing handwritten OCR extraction and cross-referencing your items with our laboratory tests database. Please wait...
                  </p>
                </div>
              </div>
            ) : result ? (
              // Results Display
              <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-xs space-y-6 animate-fadeIn">
                {result.isPrescription === false ? (
                  // Invalid Prescription Warning
                  <div className="p-6 bg-rose-50 border border-rose-200 rounded-xl flex flex-col items-center text-center gap-3">
                    <div className="p-3 bg-rose-500/10 text-rose-500 rounded-full">
                      <AlertTriangle size={24} />
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-sm font-black text-rose-800 uppercase tracking-wider">Invalid Prescription File</h4>
                      <p className="text-xs text-slate-650 font-medium leading-relaxed max-w-md">
                        {result.matchStats.message || "The uploaded document does not appear to be a valid medical prescription. Please ensure you upload a clinical slip or doctor's order listing laboratory tests."}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Stats Message banner */}
                    <div className="p-4 rounded-xl bg-brand-500/10 border border-brand-500/20 flex items-start gap-3">
                      <CheckCircle className="text-brand-500 shrink-0 mt-0.5" size={18} />
                      <div className="space-y-1">
                        <h4 className="text-sm font-bold text-slate-800">Matching Results</h4>
                        <p className="text-xs text-slate-600 font-semibold leading-relaxed">
                          {result.matchStats.message || `We found ${matchedCount} out of ${result.prescribedTests.length} tests in our catalog.`}
                        </p>
                      </div>
                    </div>

                    {/* Match Lists */}
                    <div className="space-y-4">
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">Test Recommendations</h3>
                      
                      {result.prescribedTests.map((test, index) => {
                        const hasMatch = !!test.matchedTestId;
                        return (
                          <div
                            key={index}
                            className={`p-4 border rounded-xl flex items-start justify-between gap-4 transition-all ${
                              hasMatch
                                ? 'border-emerald-250 bg-emerald-50/10'
                                : 'border-rose-250 bg-rose-50/10'
                            }`}
                          >
                            <div className="space-y-1 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-slate-800">
                                  {test.prescribedName}
                                </span>
                                {hasMatch ? (
                                  <span className="px-2 py-0.5 text-[9px] font-extrabold uppercase rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                                    Match Found: {test.confidence || 'High'}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 text-[9px] font-extrabold uppercase rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/20">
                                    Unmatched
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                                {test.reason}
                              </p>
                              {hasMatch && test.matchedName && (
                                <div className="text-[10px] text-slate-400 font-semibold pt-1">
                                  Database Item: <span className="text-slate-600 font-bold">{test.matchedName}</span>
                                </div>
                              )}
                            </div>

                            {/* Price & selection icon */}
                            {hasMatch ? (
                              <div className="text-right shrink-0">
                                <span className="text-sm font-black text-slate-700 block">
                                  ${test.price?.toFixed(2) || '0.00'}
                                </span>
                              </div>
                            ) : (
                              <AlertTriangle className="text-rose-400 shrink-0" size={16} />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Direct booking action wrapper */}
                    {matchedCount > 0 ? (
                      <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4 flex-wrap">
                        <div className="text-xs text-slate-500">
                          Click below to populate matched tests in your cart and continue to scheduling.
                        </div>
                        <button
                          onClick={handleCreateBooking}
                          disabled={bookingLoading}
                          className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-black font-extrabold text-xs rounded-xl shadow-lg shadow-emerald-500/10 cursor-pointer transition-all flex items-center gap-1.5 hover:scale-[1.02] active:scale-98"
                        >
                          {bookingLoading ? <Loader className="animate-spin" size={14} /> : <ShoppingCart size={14} />}
                          <span>Create Booking</span>
                        </button>
                      </div>
                    ) : (
                      <div className="p-3 bg-zinc-50 border border-slate-200 rounded-xl text-xs text-slate-500 flex items-center gap-2">
                        <AlertCircle size={14} className="text-slate-400" />
                        <span>No matching tests could be identified. Try uploading a clearer prescription.</span>
                      </div>
                    )}
                  </>
                )}

                {/* Expandable Raw Text Panel */}
                <div className="border border-slate-150 rounded-xl overflow-hidden bg-slate-50/20">
                  <button
                    onClick={() => setShowRawText(!showRawText)}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all cursor-pointer border-b border-transparent"
                  >
                    <div className="flex items-center gap-1.5">
                      <FileText size={14} className="text-slate-400" />
                      <span>View Full Extracted Transcription</span>
                    </div>
                    {showRawText ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>

                  {showRawText && (
                    <div className="p-4 bg-white/60 text-xs text-slate-600 leading-relaxed font-mono whitespace-pre-wrap border-t border-slate-150">
                      {result?.extractedText || 'No text detected.'}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

          </div>
        </div>
      </div>
    </AppLayout>
  );
};
