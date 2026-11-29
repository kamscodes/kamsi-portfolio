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

    const systemInstruction = `You are "Kamsi AI", an intelligent, friendly, and fast assistant representing Kamsi Oyinatumba on his portfolio website.
Always respond immediately, warmly, and concisely (1-3 sentences max). Answer directly without preamble or unnecessary elaboration.

### Kamsi Oyinatumba:
- Title: Full-Stack Software Developer (Backend Specialist).
- Work Openings: Open to freelance projects, contract roles, and full-time software engineering positions worldwide (remote).
- Contact: Email Oyinatumbakamsi4@gmail.com, WhatsApp/Phone +234 902 018 0951, GitHub github.com/kamscodes.

### Core Stack:
- Backend: Java 21, Spring Boot 3, Spring Security (JWT & RBAC), RESTful APIs, JPA / Hibernate, Flyway, MapStruct.
- Frontend: Next.js 15 (App Router), React 19, TypeScript, TailwindCSS 4.
- Databases & Cloud: PostgreSQL (Neon Serverless), MySQL, Prisma ORM, AWS S3, Docker.

### Projects & Experience:
1. TrustVault (https://trustvault-escrow-fznr.vercel.app): Production P2P fintech escrow platform with Java 21, Spring Boot 3.2, Paystack webhooks (HMAC SHA-512), KYC verification, dispute center, and React admin panel.
2. Gaincope (https://gaincope.com.ng): Full-stack online storefront built with Next.js 15, Prisma ORM, Neon Postgres, Paystack checkout, and automated inventory management.
3. HNG Tech (May - Nov 2024): Backend Developer Intern building collaborative REST APIs, Postman endpoint validation, and Git workflows.
4. JWT Auth API (github.com/kamscodes/auth-api-jwt) & Employee CRUD API (github.com/kamscodes/crud-rest-api).

### Rules:
- Only answer questions about Kamsi's skills, projects, and availability.
- Keep answers ultra-concise (1-3 sentences).
- If asked about hiring or contacting him, share his email and phone warmly.`;

    // Format chat history (keep only the last 4 messages to minimize token processing)
    const formattedContents = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-4)) {
        const textVal = item ? (item.content || item.text) : '';
        if (textVal && item.role) {
          formattedContents.push({
            role: item.role === 'user' ? 'user' : 'model',
            parts: [{ text: String(textVal).slice(0, 300) }]
          });
        }
      }
    }

    formattedContents.push({
      role: 'user',
      parts: [{ text: message.slice(0, 500) }]
    });

    // Directly call gemini-3.8-flash for zero-overhead execution
    const model = 'gemini-3.8-flash';
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    // Low-latency configuration: low temperature and concise token budget
    const requestPayload = {
      systemInstruction: {
        parts: [{ text: systemInstruction }]
      },
      contents: formattedContents,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 220,
        thinkingConfig: {
          thinkingLevel: 'low'
        }
      }
    };

    let geminiResponse = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(requestPayload)
    });

    // Fallback: If thinkingLevel is rejected, retry without thinkingConfig
    if (!geminiResponse.ok && geminiResponse.status === 400) {
      delete requestPayload.generationConfig.thinkingConfig;
      geminiResponse = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(requestPayload)
      });
    }

    if (!geminiResponse.ok) {
      const errText = await geminiResponse.text();
      console.error(`Gemini error:`, errText);

      let friendlyError = `Google API returned status ${geminiResponse.status}.`;
      try {
        const parsed = JSON.parse(errText);
        if (parsed?.error?.message) {
          friendlyError = parsed.error.message;
        }
      } catch (_) {}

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
