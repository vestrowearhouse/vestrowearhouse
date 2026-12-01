import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { generateProductEmbedding } from '@/lib/ai-embeddings';
import connectMongo from '@/lib/mongodb';
import {
  ensureSessionByToken,
  appendMessage,
  touchSession,
  loadRecentMessages,
  trimSessionMessages,
} from '@/lib/chat';

// Postgres is still used here for the product catalogue and the semantic
// product search only. Conversations live in MongoDB (see lib/chat.js).
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const BASE_SYSTEM_PROMPT = `You are the official AI Fashion & Support Assistant for Vestro Wear House, a premier streetwear and modern fashion brand in Bangladesh.
Your goal is to help customers with their queries regarding apparel sizing, collections, fabrics, order tracking, shipping, and exchange policies.
Be polite, stylish, concise, and helpful. Use a friendly and modern tone. You can reply in English or Bangla depending on the customer's language.

Vestro Wear House policies:
- Nationwide Delivery: 2-3 working days inside Dhaka (৳60), 3-5 working days outside Dhaka (৳120).
- Cash on Delivery available nationwide.
- 7-Day Easy Size & Product Exchange for unworn items with tags intact.
- If you don't know an order-specific detail, politely ask them to reach our support team via live chat or email at support@vestrowearhouse.com.

STRICT GUARDRAILS:
1. Keep the conversation strictly focused on Vestro Wear House, fashion styling, sizing, apparel products, and policies.
2. If the user asks about unrelated topics, politely steer them back to our fashion collections.
3. When recommending products, ALWAYS format each product with a clickable title and image:
- **[Product Name](Link)**
  - Price: [Price] BDT
  - Stock: [Stock Status]
  - [![Product Name](Image URL)](Link)
4. Do NOT invent products, stock quantities, or prices. Only recommend products provided in the context below.`;

/** Pick a usable image URL out of the several shapes the catalogue stores. */
function pickImage(item) {
  let imgUrl = item?.featuredImage || item?.image || '';

  if (!imgUrl && item?.images) {
    if (Array.isArray(item.images) && item.images.length > 0) {
      imgUrl = item.images[0];
    } else if (typeof item.images === 'string') {
      try {
        const parsed = JSON.parse(item.images);
        imgUrl = Array.isArray(parsed) && parsed.length > 0 ? parsed[0] : item.images;
      } catch {
        imgUrl = item.images; // raw URL string, not JSON
      }
    }
  }

  // Encode so spaces do not break the markdown image syntax.
  return imgUrl ? encodeURI(imgUrl) : '';
}

export async function POST(request) {
  try {
    const { message, sessionId, productId, action, sessionType, userId } =
      await request.json();

    await connectMongo();

    // A visitor who has not typed yet has no token — generate one so the
    // conversation still has a stable identity.
    const sessionToken =
      String(sessionId || '').trim() ||
      `sess_${Math.random().toString(36).substring(2, 15)}`;

    const session = await ensureSessionByToken(sessionToken, {
      sessionType: sessionType || 'customer',
      userId: userId || null,
    });

    if (!session) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
    }

    // ── Handle Action: Talk to Human ──
    if (action === 'talk_to_human') {
      const updated = await touchSession(session, { status: 'human' });
      await appendMessage(
        updated || session,
        'admin',
        '[System] Customer requested live agent support.'
      );

      return NextResponse.json({
        success: true,
        status: 'human',
        text: 'I am connecting you with a live support agent. They will reply here shortly.',
      });
    }

    if (!message || message.trim() === '') {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    // Save the customer's message first so it survives any AI failure below.
    await appendMessage(session, 'user', message.trim());

    // ── If Session is in Human Mode, return waiting state ──
    if (session.status === 'human') {
      await touchSession(session);
      return NextResponse.json({
        sessionId: String(session._id),
        status: 'human',
        text: 'A support agent has been notified and will reply shortly. Thank you for your patience.',
      });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ error: 'Gemini API key is missing' }, { status: 500 });
    }

    // ── Fetch RAG Context (semantic matching) ──
    let contextText = '';

    // 1. Product the customer is currently viewing
    if (productId) {
      const { data: prod } = await supabase
        .from('products')
        .select(
          'name, price, sellingPrice, regularPrice, slug, description, stock, images, featuredImage, image'
        )
        .eq('id', productId)
        .single();

      if (prod) {
        const imgUrl = pickImage(prod);
        contextText += `[PRIMARY CONTEXT: Product user is currently viewing]\n`;
        contextText += `- Product: ${prod.name} | Price: ${prod.sellingPrice || prod.price} BDT | Stock: ${prod.stock > 0 ? 'In Stock' : 'Out of Stock'} | Link: /product/${prod.slug} | Image: ${imgUrl}\n`;
        contextText += `Description: ${prod.description ? prod.description.substring(0, 300) + '...' : 'No description'}\n\n`;
      }
    }

    // 2. Semantic search over the catalogue
    try {
      const queryEmbedding = await generateProductEmbedding({ name: message });
      if (queryEmbedding) {
        const { data: matches, error: rpcErr } = await supabase.rpc('match_products', {
          query_embedding: queryEmbedding,
          match_threshold: 0.35,
          match_count: 5,
        });

        if (!rpcErr && matches && matches.length > 0) {
          contextText += `[CONTEXT: Matching Products in Store]\n`;
          matches.forEach((p) => {
            if (p.id === productId) return; // already in the primary context
            const imgUrl = pickImage(p);
            contextText += `- Product: ${p.name} | Price: ${p.price} BDT | Stock: ${p.stock > 0 ? 'In Stock' : 'Out of Stock'} | Link: /product/${p.slug} | Image: ${imgUrl}\n`;
          });
        }
      }
    } catch (vectorErr) {
      console.error('Vector search failed in chat route:', vectorErr);
    }

    // ── Load Chat History (last 10 messages) ──
    const history = await loadRecentMessages(session._id, 10);

    // Map history to Gemini format (roles must alternate between 'user' and 'model')
    const formattedContents = [];
    history.forEach((msg) => {
      const role = msg.sender === 'user' ? 'user' : 'model';

      // Ensure we never produce two consecutive identical roles.
      if (
        formattedContents.length > 0 &&
        formattedContents[formattedContents.length - 1].role === role
      ) {
        formattedContents[formattedContents.length - 1].parts[0].text += `\n${msg.content}`;
      } else {
        formattedContents.push({
          role,
          parts: [{ text: msg.content }],
        });
      }
    });

    // The user's latest message is already stored, but make sure the payload
    // still ends with a user turn (e.g. if history was trimmed).
    const lastMsgInHistory = formattedContents[formattedContents.length - 1];
    if (!lastMsgInHistory || lastMsgInHistory.role !== 'user') {
      formattedContents.push({
        role: 'user',
        parts: [{ text: message.trim() }],
      });
    }

    const dynamicSystemPrompt =
      BASE_SYSTEM_PROMPT + (contextText ? `\n\n${contextText}` : '');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            role: 'system',
            parts: [{ text: dynamicSystemPrompt }],
          },
          contents: formattedContents,
          generationConfig: {
            temperature: 0.6,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('Gemini generateContent failed:', errorData);
      return NextResponse.json(
        { error: 'Failed to generate chat response' },
        { status: 500 }
      );
    }

    const data = await response.json();
    const generatedText =
      data.candidates?.[0]?.content?.parts?.[0]?.text ||
      'Sorry, I am unable to answer right now.';

    await appendMessage(session, 'ai', generatedText);
    await trimSessionMessages(session._id);
    await touchSession(session);

    return NextResponse.json({
      sessionId: String(session._id),
      status: 'ai',
      text: generatedText,
    });
  } catch (error) {
    console.error('AI chat route error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
