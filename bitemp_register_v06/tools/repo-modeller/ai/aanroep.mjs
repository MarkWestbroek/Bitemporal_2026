// ai/aanroep.mjs — één dunne aanroep naar een OpenAI-compatibele dienst (DeepSeek, de AI-proxy van
// een Omnium-server, …). Het antwoord is één JSON-object.
//
// De sleutel of toegangscode komt uit een omgevingsvariabele waarvan alleen de NAAM wordt doorgegeven;
// de waarde komt nooit in een bestand, het rapport of de uitvoer.
//
//   REPO_MODELLER_AI_URL    standaard de proxy van app.omnium-ide.nl (toegangscode nodig)
//   REPO_MODELLER_AI_MODEL  optioneel; de proxy dwingt zijn eigen model af

export const STANDAARD_URL = "https://app.omnium-ide.nl/ai/v1/chat/completions";

/** Haalt het JSON-object uit een antwoord, ook als er een codeblok omheen staat. */
export function leesJsonAntwoord(tekst) {
  const t = String(tekst || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("het antwoord bevat geen JSON-object");
  return JSON.parse(t.slice(a, b + 1));
}

/**
 * @param {{systeem: string, gebruiker: string}} opdracht
 * @param {{sleutelEnv: string, url?: string, model?: string, haal?: typeof fetch}} opties
 * @returns {Promise<{json: any, model: string, tokens: number|null}>}
 */
export async function vraagJson(opdracht, { sleutelEnv, url, model, haal = fetch } = {}) {
  const sleutel = sleutelEnv ? process.env[sleutelEnv] : "";
  if (!sleutel) throw new Error(`omgevingsvariabele ${sleutelEnv || "(geen naam gegeven)"} is leeg; zet daar de sleutel of toegangscode in`);
  const adres = url || process.env.REPO_MODELLER_AI_URL || STANDAARD_URL;
  const antwoord = await haal(adres, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${sleutel}` },
    body: JSON.stringify({
      model: model || process.env.REPO_MODELLER_AI_MODEL || "deepseek-chat",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: opdracht.systeem }, { role: "user", content: opdracht.gebruiker }],
    }),
  });
  const tekst = await antwoord.text();
  if (!antwoord.ok) throw new Error(`AI-dienst antwoordt ${antwoord.status}: ${tekst.slice(0, 300)}`);
  const lijf = JSON.parse(tekst);
  return { json: leesJsonAntwoord(lijf.choices?.[0]?.message?.content), model: lijf.model || model || "", tokens: lijf.usage?.total_tokens ?? null };
}
