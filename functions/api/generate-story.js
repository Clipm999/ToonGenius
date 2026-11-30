export async function onRequestPost({ request, env }) {
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    });

  if (!env.GEMINI_API_KEY) {
    return json({ error: "Gemini API key is missing." }, 500);
  }

  let input;

  try {
    input = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const idea = String(input.idea || "").trim().slice(0, 2000);

  if (!idea) {
    return json({ error: "Please enter a cartoon idea." }, 400);
  }

  const prompt = `
Create an original, exciting, age-appropriate cartoon episode.

Return ONLY valid JSON:
{
  "title": "Story title",
  "summary": "Short exciting summary",
  "characters": [
    {
      "name": "Name",
      "description": "Appearance and personality"
    }
  ],
  "scenes": [
    {
      "title": "Scene title",
      "duration": "Approximate duration",
      "visual": "What viewers see",
      "action": "What happens",
      "dialogue": "Character dialogue",
      "sound": "Music and sound effects"
    }
  ],
  "ending": "How the story ends and its positive lesson"
}

Create exactly 5 entertaining scenes.
Include a beginning, middle and exciting ending.
Keep characters consistent.
Make dialogue fun and age-appropriate.
Never copy existing copyrighted characters.

Story idea: ${idea}
Animation style: ${input.style || "Colorful family-friendly 3D"}
Duration: ${input.duration || "3 minutes"}
Audience: ${input.audience || "Kids"}
Learning goal: ${input.learningGoal || "None"}
Characters: ${input.characters || "Invent original characters"}
`;

  const body = {
    contents: [{
      role: "user",
      parts: [{ text: prompt }]
    }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.7,
      maxOutputTokens: 3000,
      thinkingConfig: {
        thinkingLevel: "low"
      }
    }
  };

  async function generate() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      return await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/models/gemini-3.5-flash-lite:generateContent",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify(body)
        }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    let response = await generate();

    if (response.status === 503) {
      await new Promise(resolve =>
        setTimeout(resolve, 700 + Math.random() * 500)
      );

      response = await generate();
    }

    const result = await response.json();

    if (!response.ok) {
      return json({
        error: result?.error?.message ||
          "The AI service is temporarily unavailable."
      }, 502);
    }

    const text = result?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("") || "";

    if (!text) {
      return json({ error: "The AI returned an empty story." }, 502);
    }

    const story = JSON.parse(text);

    return json({ story });

  } catch (error) {
    return json({
      error: error.name === "AbortError"
        ? "Story generation timed out. Please try again."
        : "The AI could not complete your story. Please try again."
    }, 502);
  }
}
