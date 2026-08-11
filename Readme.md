# LabLink AI — AI-Powered Diagnostic Lab & Radiology Booking SaaS

![React](https://img.shields.io/badge/React-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express 5](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-626CD9?style=for-the-badge&logo=stripe&logoColor=white)
![Google Calendar](https://img.shields.io/badge/Google_Calendar-4285F4?style=for-the-badge&logo=google-calendar&logoColor=white)
![AWS S3](https://img.shields.io/badge/AWS_S3-569A31?style=for-the-badge&logo=amazons3&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)

LabLink AI is a modern SaaS platform designed for diagnostic laboratories. It provides an intuitive client portal for booking lab and radiology tests, managing family subscriptions, scheduling home sampling visits, and securely accessing diagnostic reports. 

The platform features robust role-based access control (Patient, Staff, Admin), automated Google Calendar scheduling synchronization, Stripe payments, an internal wallet credit ledger, and a private RAG (Retrieval-Augmented Generation) AI assistant that answers patient questions based exclusively on their uploaded medical reports.

---

## 📺 Project Walkthrough Video

<!-- PLACEHOLDER FOR WALKTHROUGH VIDEO -->
> [!NOTE]
> Add your platform product walkthrough video here. You can embed a YouTube/Vimeo link or a hosted MP4 format:
> 
> ```html
> <a href="YOUR_VIDEO_URL_HERE">
>   <img src="https://img.youtube.com/vi/YOUR_VIDEO_ID/0.jpg" alt="LabLink AI Product Walkthrough" width="100%" />
> </a>
> ```

---

## 🚀 Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React (Vite) + TypeScript, TailwindCSS, Zustand (State Management), Axios, Recharts |
| **Backend** | Node.js + Express 5 + TypeScript (ES Modules) |
| **Database** | MongoDB Atlas + Mongoose ORM |
| **Auth** | JWT (Short-lived Access Tokens & Secure `httpOnly` Refresh Cookies) |
| **File Storage** | AWS S3 (PDF reports, scan images) + Developer Mock Simulation mode |
| **Scheduling** | Google Calendar API (time slot synchronization for collection visits) |
| **Payments** | Stripe API (Payment Intents flow) + Internal Wallet Ledger |
| **AI / RAG** | LangChain + Groq + Pinecone (Patient namespace isolation) |

---

## 🛠️ Key Features

*   **Patient Catalog & Cart Checkout:** Upfront pricing, category filters, and test scheduling for patients or registered family members.
*   **Just-In-Time (JIT) Slot Reservations:** Creates a temporary 15-minute slot lock during Stripe payment checkout to prevent double-booking.
*   **Dynamic Travel Buffer-Aware Scheduling:** Automatically calculates travel buffers between visits (**20 minutes** for the same region, **45 minutes** for different regions) and blocks unavailable time slots.
*   **Late Checkout Hold Recovery:** Handles late payment events. If a patient completes payment after their 15-minute reservation expires, the system attempts to restore the slot or reassigns to an alternative phlebotomist rank-by-workload.
*   **Stripe & Wallet Payments Integration:** Supports Stripe Checkout + partial/full payment using the patient's internal credit wallet.
*   **Wallet Credit System:** Cancellation refunds are automatically credited back to the patient's wallet ledger, ready to be reused on subsequent bookings.
*   **Staff Operations Board:** Queue-based visit management (Scheduled → Sample Collected → In Lab → Report Upload) for home phlebotomists.
*   **Secure Medical Reports (AWS S3):** Reports are uploaded securely directly to AWS S3. Patient access is gated behind secure 15-minute pre-signed download URLs.
*   **PDF Text Extractor:** Automatically processes PDF documents via `pdf-parse` immediately upon upload for AI context preparation.
*   **LangChain RAG AI Assistant:** A custom chatbot that answers patient medical queries using Pinecone vector namespaces, strictly isolated per patient with built-in medical disclaimers.
*   **Admin Panel & Business Intelligence:** Live revenue trends, category distributions, test performance indicators (via Recharts), CRUD catalogs, coupon codes, and system settings.
*   **Audit Trail System:** Detailed logs recording administrative actions (such as report deactivations/deletions) for compliance.

---

## 📂 Repository Structure

```
LabLink-AI/
├── client/                 # React Frontend (Vite + TypeScript)
│   ├── src/
│   │   ├── components/     # Reusable UI components (Navbar, Cards, Badges)
│   │   ├── features/       # Feature-specific modules (auth, booking, admin, wallet, reports)
│   │   ├── pages/          # Route pages grouped by role (patient/staff/admin)
│   │   ├── hooks/          # Custom React hooks (useAuth, useCart)
│   │   ├── services/       # Axios API wrappers (booking.service.ts, report.service.ts)
│   │   ├── store/          # Zustand global state stores
│   │   ├── types/          # Shared TypeScript type definitions
│   │   └── utils/          # Formatting and conversion utilities
│
├── server/                 # Express Backend (TypeScript + ESM)
│   ├── src/
│   │   ├── config/         # System configurations (DB, Environment, Cloudinary, Stripe, AWS S3)
│   │   ├── controllers/    # Route handler request entries
│   │   ├── middleware/     # Auth, Role checker, Rate limiter, Error handler
│   │   ├── models/         # Mongoose Schemas (User, Booking, Report, Reservation, Coupon)
│   │   ├── routes/         # Express endpoints definitions
│   │   ├── services/       # Core business logic (assignment, availability, aiAssistant, payment, calendar)
│   │   ├── utils/          # Helper modules (logger, validators, token generators)
│   │   └── tests/          # Vitest integration test suites
│
└── docs/                   # Architectural blueprints & Product Planning documents
```

---

## 🔌 API Endpoint Documentation

All backend API routes are prefixed with `/api/v1`.

### 🔑 Authentication (`/auth`)
*   `POST /auth/register` — Registers a new patient account.
*   `POST /auth/login` — Authenticates user credentials and signs JWT access/refresh tokens.
*   `POST /auth/refresh` — Standard token rotation using Secure `httpOnly` cookies.
*   `POST /auth/logout` — Destroys current cookies.
*   `GET /auth/me` — Retrieves current user profile (`patient`, `staff`, or `admin`).

### 📅 Reservations & JIT Holds (`/reservations`)
*   `GET /reservations/available-slots?regionId=<id>&date=<YYYY-MM-DD>` — Evaluates phlebotomists' shifts, travel buffers, and returns free 30-min slots.
*   `POST /reservations/reserve` — Generates a 15-minute lock on a time slot, snapshotting pricing/technician metadata. Gated to patients.

### 💳 Payments (`/payments`)
*   `POST /payments/intent` — Initiates payment checks on reservations and requests a Stripe Payment Intent client secret.

### 🧪 Tests & Categories (`/tests`)
*   `GET /tests` — Browse the public test catalog.
*   `GET /tests/categories` — Browse diagnostic category trees.

### 📋 Bookings (`/bookings`)
*   `GET /bookings` — List authenticated user's current bookings.
*   `GET /bookings/:id` — View specific booking details.
*   `POST /bookings/:id/cancel` — Cancels a scheduled booking and credits the user's wallet.
*   `PATCH /bookings/:id/status` — Promotes booking stage (Staff/Admin only).

### 📄 Diagnostic Reports (`/reports`)
*   `POST /reports/upload` — Direct PDF uploads to AWS S3 (Staff/Admin only).
*   `GET /reports/patient` — List medical files belonging to the logged-in patient.
*   `GET /reports/:id/download` — Returns a secure 15-minute pre-signed URL to access the PDF.

### 🤖 AI Medical Assistant (`/ai-assistant`)
*   `POST /ai-assistant/chat` — Patient chats with their vector index namespace. Requires active patient session.

---

## ⚙️ Local Setup and Configuration

### Prerequisites
*   Node.js (v20 or higher)
*   MongoDB Instance (Local or MongoDB Atlas)

### 1. Environment Configuration

#### Backend (`server/.env`)
Create a `.env` file in the `server` directory:
```ini
PORT=5001
NODE_ENV=development
FRONTEND_URL=http://localhost:5173
MONGODB_URI=mongodb://127.0.0.1:27017/lablink-ai

JWT_ACCESS_SECRET=your_jwt_access_secret_key_32_chars
JWT_REFRESH_SECRET=your_jwt_refresh_secret_key_32_chars
ENCRYPTION_KEY=supersecretencryptionkeythatis32ch

STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Google OAuth & Calendar Integration
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REDIRECT_URI=http://localhost:5001/api/v1/auth/google/callback

# AWS S3 Config (Stockholm Region example)
AWS_ACCESS_KEY_ID=mock_aws_access_key_id # Set to mock_aws_access_key_id for developer simulation
AWS_SECRET_ACCESS_KEY=your_secret_access_key
AWS_REGION=eu-north-1
AWS_S3_BUCKET_NAME=your-reports-bucket
```

#### Frontend (`client/.env`)
Create a `.env` file in the `client` directory:
```ini
VITE_API_URL=http://localhost:5001/api/v1
```

### 2. Install Dependencies
Install packages in both directory layers:
```bash
# Frontend
cd client
npm install

# Backend
cd ../server
npm install
```

### 3. Seed Database
Run the seed script to create categories, tests, and mock roles:
```bash
cd server
npm run seed
```

Seeded credentials (default password is `password123`):
*   **Admin Dashboard:** `admin@lablink.com`
*   **Phlebotomist Staff:** `staff@lablink.com`
*   **Patient Account:** `patient@lablink.com`

---

## 🏃 Running the Application

Start development servers for both apps:

```bash
# Terminal 1: Backend Server (runs on http://localhost:5001)
cd server
npm run dev

# Terminal 2: Frontend App (runs on http://localhost:5173)
cd client
npm run dev
```

---

## 🧪 Automated Testing

We use **Vitest** for running our integration test suite. This suite validates our authentication middleware, subscription limits, wallet cancellations, auto-assignment, and region travel buffers.

```bash
cd server
# Run the integration test suite
npm run test
```

We also have standalone end-to-end integration test scripts that query the backend endpoints directly:

```bash
# Run S3 Upload, Text Extraction, and Permission Tests
cd server
npx tsx src/scratch/test_feature7.ts

# Run Admin Dashboard and Booking Analytics Metrics Tests
npx tsx src/scratch/test_feature11.ts
```

---

## 📦 Production Builds

To transpile the codebase and optimize bundles for production:

```bash
# Compile and build Frontend bundles (Vite outputs to /dist)
cd client
npm run build

# Compile and transpile Backend TypeScript (TSC outputs to /dist)
cd ../server
npm run build
```

---

## 📐 Architectural Workflows

### Checkout & Just-In-Time (JIT) Slot Reservation

```mermaid
sequenceDiagram
    autonumber
    actor Patient
    participant UI as Checkout Page
    participant API as Backend API
    participant DB as MongoDB
    participant Stripe as Stripe Gateway

    Patient->>UI: Selects slot & clicks "Pay"
    UI->>API: POST /api/v1/reservations/reserve
    API->>DB: Query Available Phlebotomists (Shift, Buffer)
    alt No phlebotomist available
        API-->>UI: 409 Conflict
        UI-->>Patient: Show "Slot Taken" error
    else Slot holds available
        API->>DB: Create Reservation (expiresAt = now + 15m)
        API-->>UI: 201 Created (reservationId, clientSecret)
    end

    UI->>Stripe: Complete payment flow
    alt Payment succeeds
        Stripe->>API: Webhook (payment_intent.succeeded)
        API->>API: Complete Reservation (DB Transaction)
        API->>DB: Promote Reservation to confirmed Booking
        API->>DB: Increment Coupon, Debit Wallet
        API->>API: Sync to Google Calendar
        API-->>Patient: Show Booking Confirmation screen
    else Payment fails / expires
        Note over DB: JIT reservation cron cleans expired holds
    end
```

### Retrieval-Augmented Generation (RAG) AI Chat

```mermaid
flowchart TD
    A[Patient sends message] --> B{Gated patient session?}
    B -- No --> C[Reject: Unauthorized]
    B -- Yes --> D[Fetch Patient S3 PDF Text Contents]
    D --> E[Vector Indexing Pinecone Namespace]
    E --> F[Query LLM with Patient Namespace Context]
    F --> G[Append built-in medical disclaimers]
    G --> H[Return response to patient]
```
