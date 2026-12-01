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
    console.error('[Kamsi AI] Missing GEMINI_API_KEY environment variable on server.');
    return res.status(500).json({
      error: "I'm taking a quick break right now. Feel free to reach out to Kamsi directly at Oyinatumbakamsi4@gmail.com or +234 902 018 0951!"
    });
  }

  try {
    const body = await parseBody(req);
    const { message, history = [] } = body || {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      console.warn('[Kamsi AI] Received empty or invalid message payload.');
      return res.status(400).json({ error: 'Please type a message so I can help you!' });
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

    // Format chat history (keep recent messages compact)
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

    // High-availability models with official Google rate limits (Flash-Lite models have highest RPM & lowest latency)
    const candidateModels = [
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash'
    ];

    let replyText = null;
    let lastErrorDetails = null;

    for (const model of candidateModels) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6500); // 6.5s timeout per model to prevent hanging

      try {
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemInstruction }]
            },
            contents: formattedContents,
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 200
            }
          }),
          signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (response.ok) {
          const data = await response.json();
          replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (replyText) {
            console.log(`Success with model ${model}`);
            break;
          }
        } else {
          const errText = await response.text();
          console.warn(`Model ${model} returned ${response.status}:`, errText);
          lastErrorDetails = errText;
          // Continue to next candidate model if busy (503), rate-limited (429), or error
        }
      } catch (err) {
        clearTimeout(timeoutId);
        console.warn(`Model ${model} error or timeout:`, err.message);
        lastErrorDetails = err.message;
        // Continue to next candidate model immediately
      }
    }

    if (!replyText) {
      console.error('[Kamsi AI] All Gemini models failed. Last error:', lastErrorDetails);
      return res.status(503).json({
        error: "I'm getting a lot of questions right now! Please wait a moment and try again, or reach out to Kamsi at Oyinatumbakamsi4@gmail.com."
      });
    }

    return res.status(200).json({ reply: replyText });

  } catch (error) {
    console.error('[Kamsi AI] Unexpected server error:', error);
    return res.status(500).json({
      error: "Something went wrong on my end. Please try again in a moment, or contact Kamsi directly at Oyinatumbakamsi4@gmail.com!"
    });
  }
}
