exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Please use POST." })
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "Gemini API key is missing. Check Netlify environment settings."
      })
    };
  }

  let input;

  try {
    input = JSON.parse(event.body || "{}");
  } catch {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Invalid request." })
    };
  }

  const idea = String(input.idea || "").trim().slice(0, 2000);

  if (!idea) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Please enter a cartoon idea." })
    };
  }

  const prompt = `
Create an original, exciting, age-appropriate cartoon episode.

Return ONLY valid JSON in this format:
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

  const requestBody = {
    contents: [{
      role: "user",
      parts: [{ text: prompt }]
    }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.7,
      maxOutputTokens: 2200,
      thinkingConfig: {
        thinkingLevel: "low"
      }
    }
  };

  async function generateStory() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      return await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=" +
          encodeURIComponent(apiKey),
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(requestBody)
        }
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  try {
    let response = await generateStory();

    if (response.status === 503) {
      await new Promise(resolve =>
        setTimeout(resolve, 700 + Math.random() * 500)
      );

      response = await generateStory();
    }

    const result = await response.json();

    if (!response.ok) {
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({
          error: result?.error?.message ||
            "The AI service is temporarily unavailable. Please try again."
        })
      };
    }

    const generatedText =
      result?.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("") || "";

    if (!generatedText) {
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({
          error: "The AI returned an empty story. Please try again."
        })
      };
    }

    const story = JSON.parse(generatedText);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ story })
    };

  } catch (error) {
    return {
      statusCode: 502,
      headers,
      body: JSON.stringify({
        error: error.name === "AbortError"
          ? "Story generation timed out. Please try again."
          : "The AI could not complete your story. Please try again."
      })
    };
  }
};
