/*
 * BriefReady rule data (website requests).
 * Rules are data, not code: the engine (engine.js) reads this object.
 * Patterns are case-insensitive regular expressions written as strings.
 * Kept as a .js file (not .json) so it also loads from file:// inside the Android app.
 */
(function (root) {
  "use strict";

  var MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

  var RULES = {
    version: "website-1.0",

    // ---------- Segmenting ----------
    // A full stop after one of these words does not end a sentence.
    abbreviations: ["rp", "e.g", "i.e", "eg", "ie", "mr", "mrs", "ms", "dr", "no", "approx", "vs", "jl", "st", "etc", "pt", "cv"],
    // " and " starts a new clause only if the words after it begin like a clause.
    clauseStarters: ["a", "an", "the", "some", "also", "maybe", "perhaps", "i", "i'll", "i'd", "i'm", "we", "we'll", "we'd", "you", "you'll", "it", "it's", "they", "our", "my", "have", "has", "show", "shows", "add", "include", "let", "make", "need", "needs", "want", "should", "must", "can", "could", "please", "then", "budget", "people", "customers", "users", "visitors", "use"],
    // Clauses that are only greetings or thanks: never reported as "not used".
    smallTalk: "^(hi|hello|hey|halo|hai|dear\\b.*|good (morning|afternoon|evening)|thanks?( you)?( so much)?|thank u|thx|ty|cheers|regards|best( regards)?|bye|see you|god bless|have a nice day|please|pls|ok|okay)[\\s!.,:;)\\-~]*$",

    // ---------- Trimming the quotation ----------
    // Applied repeatedly to the start of a clause. Only the reported quotation
    // is shortened: the original text is never changed.
    leadTrim: [
      "^(hi|hello|hey|halo|dear [a-z]+)[\\s!,.:]+",
      "^(and|also|but|so|plus|oh|then|ps|p\\.s\\.|btw|anyway)\\b[\\s,:]*",
      "^(i|we|my (client|boss|mom|mum|dad|team)|the client)\\s+(really\\s+|also\\s+|just\\s+)?(would (like|love)|'d (like|love)|need|needs|want|wants|am looking for|are looking for|'m looking for|'re looking for|require|requires|am hoping for|are hoping for)\\s+(it\\s+|them\\s+)?(to\\s+(have|be|get)\\s+|to\\s+)?",
      "^(it|the (web)?site|the page|this|that|each page|every page)\\s+(should|must|needs to|need to|has to|have to|will|can|could|would)\\s+(also\\s+)?(be able to\\s+)?",
      "^(have|has|include|includes|with|containing|add|having)\\s+",
      "^(the\\s+)?(budget|price|cost)\\s+(is|of|would be|will be|:|=)\\s*",
      "^(the\\s+)?(deadline|due date)\\s+(is|:|=)\\s*",
      "^(there should be|there must be|there needs to be|we need to have|i need to have)\\s+"
    ],
    // Removed from the end of a clause.
    tailTrim: "[\\s,;:.!?~)]*(please|pls|thanks|thank you|thx)?[\\s,;:.!?~)]*$",

    // ---------- Categories ----------
    // Tested in this order; the first match gives the clause its category.
    categories: [
      { key: "budget", name: "Budget",
        patterns: ["\\b(budget|price|pay|paying|cost|costs|fee|fees|afford|charge)\\b",
                   "(\\brp\\.?\\s?\\d|\\bidr\\b|\\brupiah\\b|\\$\\s?\\d|\\d\\s?(usd|dollars?|euros?|k|jt|juta|million|thousand|rb|ribu)\\b|€|£|₹)"] },
      { key: "revisions", name: "Changes after launch",
        patterns: ["\\b(revisions?|rounds? of (changes|edits|feedback)|changes after|after launch|after it goes live|maintenance|maintain|ongoing support|monthly updates|support after)\\b"] },
      { key: "deadline", name: "Deadline",
        patterns: ["\\b(deadline|due|go live|goes live|live by|live before|launch|launched|ready by|ready before|done by|finished by|completed by|online by|in time for|before the (opening|launch|event|holidays?))\\b",
                   "\\b(by|before|on|until)\\s+(the\\s+)?(\\d{1,2}(st|nd|rd|th)?\\s+(of\\s+)?(" + MONTHS + ")|(" + MONTHS + ")\\s+\\d{1,2}|\\d{1,2}[/.-]\\d{1,2}([/.-]\\d{2,4})?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next|this|end|christmas|new year|lebaran|ramadan|eid)\\b",
                   "\\b(next (week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|end of (the )?(week|month|year)|this (week|month|weekend)|in (a|\\d+|a few|two|three) (days?|weeks?|months?)|within (a|\\d+|a few|two|three) (days?|weeks?|months?)|tomorrow)\\b",
                   "\\b(finish|finished|complete|completed|ready)\\b.{0,25}\\b(by|before|in|this|next|within|until)\\b"] },
      { key: "hosting", name: "Domain and hosting",
        patterns: ["\\b(domain|domains|hosting|host|hosted|server|web address|cpanel|vercel|netlify|ssl)\\b",
                   "\\b[a-z0-9-]+\\.(com|id|co\\.id|net|org|my\\.id|store|shop)\\b"] },
      { key: "done", name: "Definition of done",
        patterns: ["\\b(done when|finished when|complete when|completed when|approve|approves|approval|sign[- ]?off|acceptance|accepted when|handover|hand over|final files)\\b"] },
      { key: "pages", name: "Pages",
        patterns: ["\\b(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)[- ]pages?\\b",
                   "\\bpages?\\s*(:|for|like|such as|including|called|named)",
                   "\\b(some|a few|several|many|multiple|few)\\s+pages?\\b",
                   "\\b(landing page|one[- ]page|single[- ]page)\\b"] },
      { key: "deliverable", name: "Deliverable", strong: true,
        patterns: ["\\b(need|needs|want|wants|build|make|create|looking for|redo|redesign|would like|'d like|require|requires|develop|order)\\b.{0,40}\\b(website|web site|site|webpage|web page|landing page|online (store|shop)|web ?app|logo|company profile)\\b"] },
      { key: "responsibility", name: "Responsibility",
        patterns: ["\\b(i|we|he|she|they|my [a-z]+|our [a-z]+)('ll|\\s+will|\\s+can|\\s+am going to|\\s+are going to|\\s+is going to)\\s+(send|provide|give|write|supply|handle|take care of|share|upload|deliver|prepare|bring|make|do|create|take|pay)\\b",
                   "\\b(i|we)\\s+(already\\s+)?(have|own|got)\\b",
                   "\\byou('ll|\\s+will|\\s+can|\\s+should|\\s+need to)\\s+(handle|take care of|write|provide|do|manage|set up|setup|choose|decide|buy|register|find|make|create)\\b"] },
      { key: "feature", name: "Feature",
        patterns: ["\\b(show|shows|display|displays|list|lists|feature|features|include|includes|allow|allows|let|lets|enable|so (that )?(people|customers|users|visitors|clients) can|(people|customers|users|visitors|clients) (can|should be able to))\\b",
                   "\\b(menu|gallery|form|forms|contact|order|orders|ordering|booking|book|reservations?|cart|checkout|payments?|pay online|login|log in|sign ?up|accounts?|blog|map|maps|location|search|newsletter|chat|whatsapp|testimonials?|reviews?|portfolio|shop|store|products?|catalog(ue)?|price ?list|prices|upload|download|calendar|schedule|faq|social media|instagram|tiktok|youtube|video|videos|slider|multi-?language|bilingual|admin|cms|dashboard|events?|news|promo|promos|discounts?)\\b"] },
      { key: "style", name: "Look and feel",
        patterns: ["\\b(colou?rs?|font|fonts|style|look|looks|feel|theme|vibe|branding|dark mode|light mode)\\b"] },
      { key: "deliverable", name: "Deliverable",
        patterns: ["\\b(website|web site|webpage|web page|landing page|online (store|shop)|web ?app|logo|company profile)\\b"] },
      { key: "constraint", name: "Constraint",
        patterns: ["\\b(must|only|without|has to|have to|don't|do not|no need|not need|mobile|phone|phones|responsive|wordpress|shopify|wix|php|react|bahasa|english|indonesian|halal|accessible)\\b"] }
    ],

    // A deliverable named inside a sentence about something else
    // ("Budget Rp 2.500.000 for a website for my catering"). The span is groups 1-3.
    deliverableSpan: "\\b(?:a|an|my|our|new)\\s+(?:[a-z-]+,?\\s+){0,2}?((?:(?:one|single)[- ]page|company profile|portfolio|e-?commerce|business|personal)\\s+)?(website|web site|site|webpage|web page|landing page|online store|online shop|web ?app|company profile)((?:\\s+for\\s+(?:(?!\\s+(?:with|and|that|which|to|so|where|asap)\\b)[^,.;!?\\n])+)?)",

    // Category names for points (also used by the "add a point" menu).
    categoryNames: {
      deliverable: "Deliverable", feature: "Feature", pages: "Pages", deadline: "Deadline",
      budget: "Budget", responsibility: "Responsibility", constraint: "Constraint",
      style: "Look and feel", hosting: "Domain and hosting", revisions: "Changes after launch",
      done: "Definition of done", other: "Other"
    },

    // ---------- Unclear triggers ----------
    // Hedge words: the client is not sure. Applied to any category.
    hedges: [
      { pattern: "\\b(maybe|perhaps|possibly|probably)\\b", reason: "\"{t}\" is a hedge word: the client may not be sure it is needed.", optional: true },
      { pattern: "\\b(might|may be|could be|if possible|ideally|optional|optionally|nice to have|would be nice|would be cool|if you can|not sure|i think|i guess|kind of|sort of|or something|something like|we'll see|or so)\\b", reason: "\"{t}\" shows the client has not decided.", optional: true },
      { pattern: "\\b(around|approximately|approx\\.?|roughly|about|more or less|-ish)\\s*(rp\\.?|idr|\\$|€|£|₹)?\\s*\\d", reason: "\"{t}\" is approximate, not an exact figure.", approx: true },
      { pattern: "\\d\\S*\\s*-?ish\\b", reason: "\"{t}\" is approximate, not an exact figure.", approx: true }
    ],

    // Relative dates: clear to the client, but the builder needs the exact date.
    relativeDate: "\\b(next (week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this (week|month|weekend|year)|end of (the )?(week|month|year)|in (a|\\d+|a few|two|three) (days?|weeks?|months?)|within (a|\\d+|a few|two|three) (days?|weeks?|months?)|tomorrow|before (the )?(holidays?|christmas|new year|lebaran|ramadan|eid|opening)|early next|later this)\\b",
    explicitDate: "\\b(\\d{1,2}(st|nd|rd|th)?\\s+(of\\s+)?(" + MONTHS + ")|(" + MONTHS + ")\\s+\\d{1,2}(st|nd|rd|th)?|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|\\d{4}-\\d{2}-\\d{2})\\b",

    // A feature whose method is not stated.
    vagueMethod: [
      { pattern: "\\b(a way|some way|somewhere|something|some kind of|some sort of|a place|a section|a system)\\s+(for\\s+[a-z]+\\s+)?(to|for|where)\\b", reason: "It says what is wanted, not how it should work." }
    ],

    // Vague terms. kind decides where they count:
    //   style, quality -> always reported as their own Look-and-feel point
    //   time           -> always reported as their own Deadline point
    //   budget         -> always reported as their own Budget point
    //   quantity       -> only inside Pages, Feature or Deliverable points
    vagueTerms: [
      { kind: "style", reason: "\"{t}\" is a vague style word: people picture different things.",
        terms: ["modern", "clean", "sleek", "nice", "beautiful", "pretty", "attractive", "cool", "fresh", "elegant", "stylish", "minimalist", "minimal", "eye-catching", "unique", "creative", "trendy", "premium", "luxurious", "luxury", "cute", "aesthetic", "catchy", "fancy", "classy", "colorful", "colourful", "fun"] },
      { kind: "quality", reason: "\"{t}\" is a vague quality word: it needs a measurable meaning.",
        terms: ["simple", "easy to use", "easy", "user-friendly", "user friendly", "fast", "good", "best", "high quality", "high-quality", "seo-friendly", "seo friendly", "secure", "intuitive", "seamless", "smooth", "robust", "great", "professional", "perfect", "amazing", "awesome", "interactive", "engaging", "dynamic", "advanced"] },
      { kind: "time", reason: "\"{t}\" is a vague deadline: it does not give a date.",
        terms: ["asap", "as soon as possible", "soon", "quickly", "quick", "urgent", "urgently", "right away", "immediately", "whenever", "fast as possible", "a.s.a.p"] },
      { kind: "budget", reason: "\"{t}\" is a vague budget word: it does not give an amount.",
        terms: ["cheap", "affordable", "low budget", "low-budget", "not too expensive", "reasonable", "budget-friendly", "inexpensive", "low cost", "low-cost"] },
      { kind: "quantity", reason: "\"{t}\" does not say how many.",
        terms: ["some", "a few", "several", "many", "lots of", "a lot of", "a bunch of", "various", "multiple", "etc", "and so on", "and more", "stuff", "things"] }
    ],
    vagueKindCategory: { style: "style", quality: "style", time: "deadline", budget: "budget" },
    quantityCategories: ["pages", "feature", "deliverable"],

    // ---------- Website checklist: the ten decisions ----------
    // A decision with no point at all becomes a Missing point.
    decisions: [
      { key: "purpose", name: "What is being built", priority: 1, cats: ["deliverable"],
        question: "What exactly should I build, and who is it for?" },
      { key: "pages", name: "Pages", priority: 1, cats: ["pages"],
        question: "Which pages should the website have, and what should each one be called?" },
      { key: "features", name: "Features", priority: 1, cats: ["feature"],
        question: "What should visitors be able to do on the website (for example: see a menu, contact you, place an order)?" },
      { key: "deadline", name: "Deadline", priority: 1, cats: ["deadline"],
        question: "On what date must the website be live?" },
      { key: "done", name: "Definition of done", priority: 1, cats: ["done"],
        question: "What will count as finished? For example: all pages live on your domain and approved by you." },
      { key: "content", name: "Page text", priority: 2, cats: [],
        match: "\\b(text|texts|copy|copywriting|wording|words|descriptions?|articles?|content|blog posts?|captions?|writing)\\b",
        question: "Who will write the text for the pages, such as descriptions and prices?" },
      { key: "budget", name: "Budget", priority: 2, cats: ["budget"],
        question: "What is your budget for this project?" },
      { key: "hosting", name: "Domain and hosting", priority: 2, cats: ["hosting"],
        question: "Do you already have a domain name and hosting, or should I arrange them?" },
      { key: "style", name: "Look and feel", priority: 3, cats: ["style"],
        question: "Could you share two or three websites whose style you like, or the colours you want?" },
      { key: "revisions", name: "Changes after launch", priority: 3, cats: ["revisions"],
        question: "How many rounds of changes do you expect, and will you need updates after launch?" }
    ],

    // ---------- Questions for Unclear points ----------
    // {q} = the client's quoted words, {t} = the vague word, {o} = the other quoted point.
    questionTemplates: {
      style: "\"{T}\" can mean different things. Could you share two or three websites whose style you like?",
      quality: "You wrote \"{t}\". What would make it \"{t}\" for you? An example website would help.",
      time: "You wrote \"{q}\". On what exact date must the website be live?",
      timeConflict: "You wrote \"{q}\" and \"{o}\". Is {od} the final deadline?",
      dateConflict: "You wrote \"{q}\" and \"{o}\". Which date is the real deadline?",
      budgetConflict: "You wrote \"{q}\" and \"{o}\". Which amount is the budget?",
      budget: "You wrote \"{q}\". What amount do you have in mind?",
      quantity: "You wrote \"{q}\". How many exactly, and which ones?",
      hedge: "You wrote \"{q}\". Is this needed for launch, or is it optional?",
      approx: "You wrote \"{q}\". What is the maximum budget?",
      approxOther: "You wrote \"{q}\". What is the exact number?",
      relative: "You wrote \"{q}\". What exact date is that?",
      methodOrder: "You mentioned \"{q}\". Should orders come to you by WhatsApp, through a form, or with online payment?",
      methodContact: "You mentioned \"{q}\". Should people reach you by a contact form, WhatsApp or email?",
      methodBooking: "You mentioned \"{q}\". Should bookings come by WhatsApp, a form, or an online calendar?",
      method: "You mentioned \"{q}\". How exactly should this work?",
      question: "You asked \"{q}\". Should this be part of the job, and if so, what exactly do you need?",
      user: "About \"{q}\": could you explain exactly what you mean?"
    },
    maxQuestions: 7,

    // Words that suggest a website request (for "Detect automatically").
    websiteWords: "\\b(website|web site|site|webpage|web page|landing page|home ?page|online (store|shop)|web ?app|domain|hosting|wordpress|page|pages)\\b"
  };

  root.BRIEF_RULES = RULES;
  if (typeof module !== "undefined" && module.exports) module.exports = RULES;
})(typeof window !== "undefined" ? window : globalThis);
