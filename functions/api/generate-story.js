export async function onRequestPost({ request, env }) {
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    });

  try {
    const body = await request.json();

    const {
      idea,
      style = "Colorful family-friendly 3D",
      duration = "3 minutes",
      audience = "Kids",
      learningGoal = "",
      characters = []
    } = body;

    if (!idea || !idea.trim()) {
      return json({ error: "Please enter a story idea." }, 400);
    }

    if (!env.OPENROUTER_API_KEY && !env.GEMINI_API_KEY) {
      return json({ error: "No AI API keys are configured." }, 500);
    }

    const prompt = `
Create an original, entertaining, age-appropriate cartoon episode.

STORY IDEA:
${idea}

ANIMATION STYLE:
${style}

EPISODE DURATION:
${duration}

TARGET AUDIENCE:
${audience}

LEARNING GOAL:
${learningGoal || "Include a positive lesson naturally."}

CHARACTERS:
${JSON.stringify(characters)}

REQUIREMENTS:
- Create an original cartoon story.
- Make it fun, imaginative, and appropriate for children.
- Include interesting dialogue and visual action.
- Give every character a distinct personality.
- Create exactly 5 scenes.
- Make the story feel like a complete episode.
- Include a meaningful ending.
- Return valid JSON only. Do not use markdown.

Return this exact JSON structure:

{
  "title": "Episode title",
  "summary": "Short episode summary",
  "characters": [
    {
      "name": "Character name",
      "description": "Detailed visual description and personality"
    }
  ],
  "scenes": [
    {
      "sceneNumber": 1,
      "title": "Scene title",
      "description": "What happens visually in the scene",
      "dialogue": [
        {
          "character": "Character name",
          "line": "Spoken dialogue"
        }
      ],
      "imagePrompt": "Detailed visual prompt for creating this cartoon scene"
    }
  ],
  "ending": "How the episode ends"
}
`;

    function parseStory(content) {
      const cleaned = content
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();

      const story = JSON.parse(cleaned);

      if (
        !story.title ||
        !Array.isArray(story.characters) ||
        !Array.isArray(story.scenes) ||
        story.scenes.length !== 5
      ) {
        throw new Error("The AI returned an incomplete story.");
      }

      return story;
    }

    async function generateWithOpenRouter() {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);

      try {
        const response = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Authorization": `Bearer ${env.OPENROUTER_API_KEY}`,
              "Content-Type": "application/json",
              "X-OpenRouter-Title": "ToonGenius"
            },
            body: JSON.stringify({
              model: "openrouter/free",
              messages: [
                {
                  role: "system",
                  content: "You are a professional children's cartoon writer. Always return valid JSON."
                },
                {
                  role: "user",
                  content: prompt
                }
              ],
              response_format: { type: "json_object" },
              temperature: 0.7,
              max_tokens: 3000
            })
          }
        );

        if (!response.ok) {
          throw new Error(`OpenRouter returned HTTP ${response.status}`);
        }

        const result = await response.json();
        const content = result.choices?.[0]?.message?.content;

        if (!content) {
          throw new Error("OpenRouter returned an empty response.");
        }

        return parseStory(content);
      } finally {
        clearTimeout(timeout);
      }
    }

    async function generateWithGemini() {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);

      try {
        const response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
          {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": env.GEMINI_API_KEY
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.7,
                maxOutputTokens: 3000,
                responseMimeType: "application/json"
              }
            })
          }
        );

        if (!response.ok) {
          throw new Error(`Gemini returned HTTP ${response.status}`);
        }

        const result = await response.json();
        const content =
          result.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!content) {
          throw new Error("Gemini returned an empty response.");
        }

        return parseStory(content);
      } finally {
        clearTimeout(timeout);
      }
    }

    // Try OpenRouter first.
    if (env.OPENROUTER_API_KEY) {
      try {
        const story = await generateWithOpenRouter();

        return json({
          success: true,
          provider: "OpenRouter",
          story
        });
      } catch (error) {
        console.error("OpenRouter failed:", error.message);
      }
    }

    // Try Gemini as a fallback.
    if (env.GEMINI_API_KEY) {
      try {
        const story = await generateWithGemini();

        return json({
          success: true,
          provider: "Gemini",
          story
        });
      } catch (error) {
        console.error("Gemini failed:", error.message);
      }
    }

    return json({
      error: "AI generation failed. Please try again shortly."
    }, 503);

  } catch (error) {
    console.error("ToonGenius error:", error);

    return json({
      error: error.message || "Something went wrong."
    }, 500);
  }
}
