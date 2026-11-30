exports.handler = async (event) => {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Use POST to generate a story." }) };
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: "The Gemini key is not available to this function. Check that GEMINI_API_KEY is saved with Functions scope, then redeploy." }) };
  }
  let input;
  try { input = JSON.parse(event.body || "{}"); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ error: "The request was not valid JSON." }) }; }

  const idea = String(input.idea || "").trim().slice(0, 2500);
  if (!idea) return { statusCode: 400, headers, body: JSON.stringify({ error: "Please enter a cartoon idea." }) };

  const prompt = `You are ToonGenius, a creative writer for original, age-appropriate cartoons. Create a complete, original cartoon episode plan using the user's idea.
Return ONLY valid JSON with this exact structure:
{
 "title":"short catchy title",
 "summary":"2-3 sentence summary",
 "characters":[{"name":"name","description":"appearance and personality"}],
 "scenes":[{"title":"scene title","duration":"approximate duration","visual":"what viewers see and camera/action details","action":"what happens","dialogue":"speaker: line of dialogue and/or narrator text","sound":"music and sound effect suggestions"}],
 "ending":"how the story resolves and its positive takeaway"
}
Make 5 to 9 scenes suitable for the requested duration, with a clear beginning, middle and ending. Keep the dialogue lively and understandable for the audience. Keep characters consistent. Make it original and do not imitate any existing franchise, studio, or copyrighted character. The selected style is a visual direction only; do not claim this creates a rendered video.
User idea: ${idea}
Animation style: ${String(input.style || "Colorful family-friendly 3D")}
Target length: ${String(input.duration || "3 minutes")}
Audience: ${String(input.audience || "Kids")}
Learning goal: ${String(input.learningGoal || "None specified")}
Requested characters: ${String(input.characters || "Invent fitting original characters if needed")}`;

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=" + encodeURIComponent(apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.8, maxOutputTokens: 6500 }
      })
    });
    const result = await response.json();
    if (!response.ok) {
      const msg = result?.error?.message || "Gemini could not complete the request.";
      return { statusCode: response.status === 429 ? 429 : 502, headers, body: JSON.stringify({ error: msg }) };
    }
    const text = result?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
    let story;
    try { story = JSON.parse(text); }
    catch { return { statusCode: 502, headers, body: JSON.stringify({ error: "The AI returned an unreadable story. Please try again." }) }; }
    return { statusCode: 200, headers, body: JSON.stringify({ story }) };
  } catch (err) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: "Could not reach the AI service. Check your connection and try again." }) };
  }
};
