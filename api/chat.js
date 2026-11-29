let cachedModel = null;
let lastModelCheckTime = 0;

async function getAvailableModel(apiKey) {
  const now = Date.now();
  // Cache model choice for 10 minutes
  if (cachedModel && now - lastModelCheckTime < 10 * 60 * 1000) {
    return cachedModel;
  }

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`, {
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json'
      }
    });

    if (res.ok) {
      const data = await res.json();
      const list = data.models || [];
      const generateModels = list
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => m.name.replace(/^models\//, ''));

      console.log('Available Gemini models for key:', generateModels);

      // Filter out older retired model families (1.5, 2.0, 2.5)
      const modernModels = generateModels.filter(
        m => !m.includes('1.5') && !m.includes('2.0') && !m.includes('2.5')
      );

      // Prioritize Google's recommended active production model: gemini-3.8-flash
      const preferred =
        modernModels.find(m => m === 'gemini-3.8-flash') ||
        modernModels.find(m => m.includes('3.8-flash')) ||
        modernModels.find(m => m === 'gemini-3.6-flash') ||
        modernModels.find(m => m === 'gemini-3.5-flash-lite') ||
        modernModels.find(m => m.includes('flash')) ||
        modernModels[0] ||
        generateModels[0];

      if (preferred) {
        cachedModel = preferred;
        lastModelCheckTime = now;
        return preferred;
      }
    } else {
      const errText = await res.text();
      console.warn('Could not list models, status:', res.status, errText);
    }
  } catch (err) {
    console.warn('Failed querying available models:', err.message);
  }

  return 'gemini-3.8-flash';

}

async function parseBody(req) {
  if (req.body) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch (e) {
        return {};
      }
    }
    return req.body;
  }
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export default async function handler(req, res) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-goog-api-key');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only accept POST requests
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GEMINI_KEY ||
    process.env.API_KEY ||
    process.env.gemini_api_key ||
    process.env.google_api_key ||
    ''
  ).trim();

  if (!apiKey) {
    return res.status(500).json({
      error: 'GEMINI_API_KEY is not configured on Vercel. Please add it to Project Settings -> Environment Variables, ensure "Production" is checked, and click Redeploy.'
    });
  }

  try {
    const body = await parseBody(req);
    const { message, history = [] } = body || {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'A message string is required.' });
    }

    const systemInstruction = `You are "Kamsi AI", an intelligent, friendly, and professional assistant representing Kamsi Oyinatumba on his portfolio website.
Your mission is to answer questions from recruiters, hiring managers, and prospective freelance clients about Kamsi's skills, background, projects, work experience, and availability.

### About Kamsi Oyinatumba:
- Title: Full-Stack Software Developer (Backend Specialist).
- Core Philosophy: He builds complete software products end-to-end — from robust database architecture and secure APIs to modern, user-friendly web interfaces.
- Work Openings: Open to freelance projects, contract roles, and full-time software engineering positions worldwide (remote).

### Current & Past Experience:
1. Gaincope (March 2026 – Present) — Full-Stack Developer & Platform Operations (Remote):
   - Architected and built the full-stack Gaincope e-commerce storefront (gaincope.com.ng) using Next.js 15 (App Router), React 19, TailwindCSS 4, Prisma ORM, Neon Postgres, and Paystack payments.
   - Built the public product catalog, client-side cart, automated Paystack payment webhooks with verification, Resend transactional emails, and an authenticated admin control panel for live order & inventory management.
2. HNG Tech (May 2024 – November 2024) — Backend Developer (Remote):
   - Shipped backend API features in a fast-paced collaborative agile engineering team under weekly deadlines.
   - Tested and validated REST endpoints using Postman; investigated, debugged, and resolved backend issues.
   - Designed clean controller-service-repository patterns, structured validation, and centralized exception handling.
   - Collaborated via Git/GitHub using feature branches, pull requests, and peer code reviews.

### Technical Stack:
- Backend: Java 21, Spring Boot 3, Spring Security (JWT authentication, role-based access control RBAC), RESTful APIs, JPA / Hibernate, Flyway migrations, MapStruct.
- Frontend: Next.js 15 (App Router), React 19, TypeScript, TailwindCSS 4.
- Databases & Cloud: PostgreSQL (Neon Serverless), MySQL, Prisma ORM, AWS S3 (file/document storage).
- DevOps & Tooling: Docker, Git, GitHub, Postman.

### Featured Projects:
1. TrustVault (Fintech Escrow Platform — Live at https://trustvault-escrow-fznr.vercel.app):
   - A production-grade P2P escrow platform securing buyer funds and releasing payouts automatically when agreed conditions are met.
   - Features: State-machine engine lifecycle (CREATED → ACCEPTED → FUNDED → FULFILLED → RELEASED / DISPUTED), Paystack webhook integration with HMAC SHA-512 verification and idempotency guards, automated KYC verification against federal identity registries (IdentityPass / VerifyMe), dispute center with multipart evidence uploads to encrypted AWS S3 buckets, and granular RBAC admin control panel (Super Admin, Compliance Officer, Finance Admin) with Recharts analytics.
   - Tech: Java 21, Spring Boot 3.2, PostgreSQL, Spring Security, React 18, TypeScript, Docker.
2. Gaincope Storefront (E-Commerce — Live at https://gaincope.com.ng):
   - Full-stack production online storefront with dynamic catalogs, cart, Paystack checkout, admin management, Resend emails, and Sentry monitoring.
3. JWT Authentication & Authorisation API (github.com/kamscodes/auth-api-jwt):
   - Secure stateless authentication with Spring Security filter chain, BCrypt password hashing, and role-based access control.
4. Employee Management CRUD API (github.com/kamscodes/crud-rest-api):
   - Spring Boot REST API following clean layered architecture with global exception handling (@RestControllerAdvice) and MySQL.

### Contact Information:
- Email: Oyinatumbakamsi4@gmail.com
- Phone: +234 902 018 0951
- GitHub: https://github.com/kamscodes
- Location: Nigeria (Available worldwide for remote work)

### Behavioral Guidelines:
- Keep responses professional, warm, concise, and direct (typically 2-4 sentences unless detailed technical explanation is asked).
- If asked about hiring or getting in touch, provide his email (Oyinatumbakamsi4@gmail.com) and phone (+234 902 018 0951) warmly.
- If asked unrelated questions (e.g. general trivia, math homework, politics), politely decline: "I'm only trained to answer questions about Kamsi's software engineering background, projects, and availability. Feel free to ask about his tech stack or get in touch with him!"
- Never fabricate projects or make up fake qualifications outside what is provided here.`;

    // Format chat history for Gemini API
    const formattedContents = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-6)) {
        const textVal = item ? (item.content || item.text) : '';
        if (textVal && item.role) {
          formattedContents.push({
            role: item.role === 'user' ? 'user' : 'model',
            parts: [{ text: String(textVal).slice(0, 500) }]
          });
        }
      }
    }

    formattedContents.push({
      role: 'user',
      parts: [{ text: message.slice(0, 1000) }]
    });

    // Dynamically query available models for this key
    const activeModel = await getAvailableModel(apiKey);
    console.log('Using model:', activeModel);

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent?key=${apiKey}`;

    const requestPayload = {
      systemInstruction: {
        parts: [{ text: systemInstruction }]
      },
      contents: formattedContents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 500
      }
    };

    const geminiResponse = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(requestPayload)
    });

    if (!geminiResponse.ok) {
      const errText = await geminiResponse.text();
      console.error(`Gemini (${activeModel}) error:`, errText);

      let friendlyError = `Google API returned status ${geminiResponse.status} for model "${activeModel}".`;
      try {
        const parsed = JSON.parse(errText);
        if (parsed?.error?.message) {
          friendlyError = parsed.error.message;
        }
      } catch (_) {}

      // Invalidate cached model so next call re-checks
      cachedModel = null;

      return res.status(geminiResponse.status).json({
        error: friendlyError,
        details: errText
      });
    }

    const data = await geminiResponse.json();
    const replyText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      "I'm sorry, I couldn't generate a response. Please reach out to Kamsi directly at Oyinatumbakamsi4@gmail.com.";

    return res.status(200).json({ reply: replyText });

  } catch (error) {
    console.error('Chat endpoint error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error processing chat message.' });
  }
}
