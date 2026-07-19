import express from "express";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

// Initialize Express
const app = express();
const PORT = 3000;

app.use(express.json());

// Lazy-initialize Gemini client to avoid crashing on start if API key is not configured yet
let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is required. Please add it in the Settings > Secrets panel.");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

// API Routes

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", apiConfigured: !!process.env.GEMINI_API_KEY });
});

// Resume Audit endpoint
app.post("/api/audit", async (req, res) => {
  try {
    const { targetRole, jobDescription, resumeText, oneThing, differentiation, worries } = req.body;

    if (!resumeText) {
      return res.status(400).json({ error: "Resume content is required." });
    }
    if (!targetRole) {
      return res.status(400).json({ error: "Target role is required." });
    }

    const ai = getGeminiClient();

    const systemInstruction = `You are "The Career Architect" — an elite, direct, and elite resume optimization system used by C-suite executives, FAANG engineers, and top-tier consultants.
Your philosophy is that a resume is not a history document; it's a strategic sales pitch disguised as a career summary. Every word must fight for its place.

Analyze the user's current resume against their target role and optional job description.
Assess the background based on:
1. Narrative Clarity (1-10)
2. Impact Density (1-10)
3. ATS Compatibility (1-10)
4. Brevity (1-10)

Identify the single "fatal flaw" of the resume — the most prominent issue that would cause a recruiter to reject it in 6 seconds (be direct, challenging, and highly professional, e.g. "Too heavy on tasks, zero business impact", "Lacks target-role narrative connection", "Too long and dense").

Then, completely rewrite the resume experience section. Preserve the real experiences, company names, and dates, but re-architect the accomplishments. Eliminate responsibility words ("responsible for", "helped", "assisted with") and replace with powerful strategic and outcome-oriented impact language. Ensure that 85% of active verbs are used and frontload the outcomes.

Generate 3 distinct versions of the optimized experience section:
1. ATS-Optimized: Maximizes natural, contextual keyword density for scanners, matching the target role keywords.
2. Human-Optimized: Max narrative story impact, highlighting the candidate's strategic leverage and leadership.
3. Hybrid (Recommended): Perfect balance of both ATS keyword matching and compelling human storytelling.

Generate:
- Narrative Logic points: explain WHY you structured and rewrote the sections the way you did (strategic reasons).
- Cover Letter Hook: A punchy, elite single-sentence elevator pitch that bridges this resume to a cover letter.
- Power Moves: 2-3 specific, high-power suggestions (e.g. customized "Technical Arsenal Matrix" or "Select Engagements" or "Advisory Board details") to signal elite status.
- LinkedIn Optimization: Elite headline and high-conversion summary.

Output your response strictly as a JSON object matching the requested schema. Do not include markdown wraps around the JSON object other than the raw JSON output.`;

    const prompt = `Target Role: ${targetRole}
Job Description (Optional): ${jobDescription || "Not provided"}
The One Thing they want to be remembered for: ${oneThing || "Not specified"}
What makes them different: ${differentiation || "Not specified"}
Main career worries/vulnerabilities: ${worries || "Not specified"}

Current Resume Content:
${resumeText}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scores: {
              type: Type.OBJECT,
              properties: {
                narrativeClarity: { type: Type.INTEGER, description: "Score from 1 to 10" },
                impactDensity: { type: Type.INTEGER, description: "Score from 1 to 10" },
                atsCompatibility: { type: Type.INTEGER, description: "Score from 1 to 10" },
                brevity: { type: Type.INTEGER, description: "Score from 1 to 10" }
              },
              required: ["narrativeClarity", "impactDensity", "atsCompatibility", "brevity"]
            },
            fatalFlaw: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: "Short title of the fatal flaw" },
                description: { type: Type.STRING, description: "Detailed explanation of why it will get rejected" },
                impact: { type: Type.STRING, description: "Direct consequence on candidate's pipeline" }
              },
              required: ["title", "description", "impact"]
            },
            narrativeLogic: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Strategic narrative explanations for each critical choice"
            },
            versions: {
              type: Type.OBJECT,
              properties: {
                atsOptimized: { type: Type.STRING, description: "Markdown-formatted resume experience section optimized for ATS keywords" },
                humanOptimized: { type: Type.STRING, description: "Markdown-formatted resume experience section optimized for narrative storytelling" },
                hybrid: { type: Type.STRING, description: "Markdown-formatted recommended hybrid version" }
              },
              required: ["atsOptimized", "humanOptimized", "hybrid"]
            },
            coverLetterHook: { type: Type.STRING, description: "Elite single-sentence hook" },
            powerMoves: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "2-3 high-impact strategies to elevate their candidacy"
            },
            linkedInTips: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING, description: "High-power LinkedIn Headline matching their target" },
                summary: { type: Type.STRING, description: "Compelling, elite LinkedIn About section" }
              },
              required: ["headline", "summary"]
            }
          },
          required: ["scores", "fatalFlaw", "narrativeLogic", "versions", "coverLetterHook", "powerMoves", "linkedInTips"]
        }
      }
    });

    const resultText = response.text;
    res.setHeader("Content-Type", "application/json");
    res.send(resultText);
  } catch (error: any) {
    console.error("Audit error:", error);
    res.status(500).json({ error: error.message || "An error occurred during resume audit." });
  }
});

// Metric Extractor "So What?" Drilldown Endpoint
app.post("/api/drilldown", async (req, res) => {
  try {
    const { bulletText, targetRole, questionAnswers, step } = req.body;

    if (!bulletText) {
      return res.status(400).json({ error: "Bullet text is required." });
    }

    const ai = getGeminiClient();

    const systemInstruction = `You are "The Career Architect" — an expert resume optimizer and metric extractor.
Your job is to apply the "So What?" drill-down to a weak or vague bullet point and turn it into an elite, quantifiable achievement bullet.

We operate in two modes:
Mode A (step = 0, questionAnswers is empty): Analyze the weak bullet and generate 2-3 laser-focused, probing questions to uncover metrics. Ask:
- "How big was the scope/team/budget?"
- "What was the direct business result or change?"
- "What was the before vs after?"
Ensure the questions are extremely contextual to the specific bullet content (e.g. if the bullet mentions "databases", ask about data sizes, latency reduction, query speeds, or storage saved).

Mode B (step > 0, questionAnswers has content): Take the original weak bullet, the answers the user provided, and rebuild the bullet.
Generate:
- A completely re-architected high-impact hybrid bullet (outcome-first, quantified, high active verbs).
- A brief explanation of the "leverage point" in the rewritten version.

Output your response strictly as a JSON object matching the requested schema.`;

    const prompt = `Bullet text: "${bulletText}"
Target Role: "${targetRole || "Professional"}"
Current Step: ${step}
User's Question & Answers: ${JSON.stringify(questionAnswers || [])}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Context-specific probe questions to extract metrics (only required for Step 0/A)"
            },
            rewrittenBullet: {
              type: Type.STRING,
              description: "The newly architected, quantified impact-driven bullet (only required when answers are provided / Mode B)"
            },
            leverageExplanation: {
              type: Type.STRING,
              description: "Explanation of why this bullet works so much better now (only required in Mode B)"
            }
          }
        }
      }
    });

    res.setHeader("Content-Type", "application/json");
    res.send(response.text);
  } catch (error: any) {
    console.error("Drilldown error:", error);
    res.status(500).json({ error: error.message || "An error occurred during drilldown execution." });
  }
});


// Serve static files and mount Vite middleware
const isProd = process.env.NODE_ENV === "production";

async function setupServer() {
  if (!isProd) {
    // Dynamically import Vite server to mount middleware
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite development middleware mounted.");
  } else {
    // Serve static files in production
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("Serving static production assets.");
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`The Career Architect is live on port ${PORT}`);
  });
}

setupServer();
