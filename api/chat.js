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
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only accept POST requests
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  // Check for common variations and case sensitivity in environment variable names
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
    const candidateKeys = Object.keys(process.env).filter(
      k => /gemini|google|key/i.test(k)
    );
    const hint = candidateKeys.length > 0
      ? ` Found related variable name(s): ${candidateKeys.join(', ')}.`
      : '';
    return res.status(500).json({
      error: `GEMINI_API_KEY is not configured on Vercel.${hint} Please verify the name in Vercel Settings -> Environment Variables, ensure "Production" is checked, and click Redeploy.`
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

    // Try gemini-2.0-flash first; fallback to gemini-1.5-flash if needed
    const models = ['gemini-2.0-flash', 'gemini-1.5-flash'];
    let replyText = null;
    let lastErrorDetails = null;

    for (const model of models) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      try {
        const geminiResponse = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: {
              parts: [{ text: systemInstruction }]
            },
            contents: formattedContents,
            generationConfig: {
              temperature: 0.4,
              maxOutputTokens: 500
            }
          })
        });

        if (geminiResponse.ok) {
          const data = await geminiResponse.json();
          replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (replyText) break;
        } else {
          const errText = await geminiResponse.text();
          lastErrorDetails = errText;
          console.error(`Gemini (${model}) error:`, errText);
        }
      } catch (err) {
        lastErrorDetails = err.message;
        console.error(`Fetch to Gemini (${model}) failed:`, err);
      }
    }

    if (!replyText) {
      let friendlyError = 'Could not generate a response from Gemini.';
      try {
        const parsed = JSON.parse(lastErrorDetails);
        if (parsed?.error?.message) {
          friendlyError = parsed.error.message;
        }
      } catch (_) {}

      return res.status(502).json({
        error: friendlyError,
        details: lastErrorDetails
      });
    }

    return res.status(200).json({ reply: replyText });
  } catch (error) {
    console.error('Chat endpoint error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error processing chat message.' });
  }
}
