export interface SuggestedPrompt {
  icon: string;
  text: string;
}

export function getSuggestedPrompts(language: string): SuggestedPrompt[] {
  return [
    {
      icon: "sprout",
      text:
        language === "hi"
          ? "गेहूं में पहली सिंचाई और यूरिया की सही मात्रा क्या है?"
          : "Optimal fertilizer schedule for wheat at crown root initiation",
    },
    {
      icon: "crop",
      text:
        language === "hi"
          ? "टमाटर के पत्तों में पीलापन और मुड़न का क्या उपाय है?"
          : "How to identify and treat leaf curl virus and yellowing",
    },
    {
      icon: "flask",
      text:
        language === "hi"
          ? "मिट्टी का pH 7.8 होने पर कौन सी खाद डालनी चाहिए?"
          : "Recommended nutrient amendments for alkaline soil (pH > 7.5)",
    },
    {
      icon: "droplets",
      text:
        language === "hi"
          ? "सर्दियों में हल्की दोमट मिट्टी में सिंचाई का अंतराल क्या रखें?"
          : "Irrigation interval for sandy loam soil during vegetative stage",
    },
  ];
}
