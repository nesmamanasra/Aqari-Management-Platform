import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { message, properties } = await req.json();
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    if (!OPENAI_API_KEY) {
      throw new Error("OPENAI_API_KEY is missing");
    }

    const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `
أنت مساعد عقاري ذكي.
استخرج طلب المستخدم كـ JSON فقط بدون شرح.
القيم المسموحة:
operation_type: بيع أو إيجار
property_type: شقة أو بيت أو فيلا أو أرض أو محل أو مصيف
fields:
city, property_type, operation_type, max_price
إذا لم تعرف قيمة اجعلها null.
`,
          },
          { role: "user", content: message },
        ],
        temperature: 0.1,
      }),
    });

    const aiData = await aiRes.json();

    if (!aiRes.ok) {
      throw new Error(aiData?.error?.message || "OpenAI request failed");
    }

    let filters = {};
    try {
      filters = JSON.parse(aiData.choices?.[0]?.message?.content || "{}");
    } catch {
      filters = {};
    }

    const normalize = (v: unknown) =>
      String(v || "")
        .trim()
        .toLowerCase()
        .replace(/[أإآ]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي");

    const results = (properties || [])
      .filter((item: any) => item.status === "متاح")
      .filter((item: any) => {
        const cityOk =
          !filters.city || normalize(item.city).includes(normalize(filters.city));

        const typeOk =
          !filters.property_type ||
          normalize(item.property_type).includes(normalize(filters.property_type));

        const operationOk =
          !filters.operation_type ||
          normalize(item.operation_type).includes(normalize(filters.operation_type));

        const priceOk =
          !filters.max_price || Number(item.price || 0) <= Number(filters.max_price);

        return cityOk && typeOk && operationOk && priceOk;
      })
      .slice(0, 3);

    return new Response(JSON.stringify({ filters, results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({
        error: error.message || "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
