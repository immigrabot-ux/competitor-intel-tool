// src/services/ai.js
// AI-powered review categorization using Claude
const Anthropic = require('@anthropic-ai/sdk');

let client = null;

// Initialize Anthropic client
function getClient() {
  if (!client) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY is not set in environment variables');
    }
    client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY
    });
  }
  return client;
}

// Convert star rating string to number
function starRatingToNumber(rating) {
  const ratings = {
    'ONE': 1,
    'TWO': 2,
    'THREE': 3,
    'FOUR': 4,
    'FIVE': 5
  };
  return ratings[rating] || parseInt(rating) || 0;
}

// Categorize a single review using Claude
async function categorizeReview(reviewText, starRating) {
  const client = getClient();
  const numericRating = typeof starRating === 'string' ? starRatingToNumber(starRating) : starRating;
  const wordCount = (reviewText || '').split(/\s+/).filter(w => w.length > 0).length;

  try {
    const response = await client.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 800,
      messages: [
        {
          role: 'user',
          content: `Analyze this customer review (${numericRating} stars, ${wordCount} words) and return ONLY valid JSON with these fields:

BASIC CATEGORIZATION:
1. sentiment: "positive", "neutral", or "negative"
2. topics: array from: ["quality", "price", "communication", "timeliness", "professionalism", "cleanliness", "warranty", "customer_service"]
3. quotable: boolean - good for marketing materials
4. quote_snippet: best 1-2 sentence quote if quotable, else empty string
5. needs_attention: boolean - negative review needing response
6. summary: one sentence summary

SOCIAL MEDIA ANALYSIS (be strict - most reviews are NOT social media worthy):
7. storyScore: 1-10 - Does it tell a STORY? Does it explain WHY they chose this company, what problem they had, how it was solved? Generic praise = 1-3, mentions specifics = 4-6, tells a compelling story = 7-10
8. specificityScore: 1-10 - Does it mention SPECIFIC details like employee names, project types, exact problems solved, specific outcomes? Vague = 1-3, some details = 4-6, very specific = 7-10
9. emotionalImpact: 1-10 - Does it have emotional language that connects? Dry/factual = 1-3, some emotion = 4-6, genuinely moving/enthusiastic = 7-10
10. socialMediaWorthy: boolean - TRUE only if ALL of these: (a) 4-5 stars, (b) 50+ words, (c) tells a story or has specific details, (d) NOT generic praise like "great service" or "highly recommend"
11. quotableSnippet: If socialMediaWorthy, extract the BEST 1-2 sentences for social media. Clean up grammar if needed. Empty string if not worthy.
12. suggestedPlatform: If socialMediaWorthy, suggest "instagram", "facebook", or "google_ads" based on content style
13. suggestedHeadline: If socialMediaWorthy, write a short attention-grabbing headline/hook (under 10 words)

IMPORTANT: Filter OUT dry reviews. "Great service!", "Highly recommend", "5 stars", short generic praise = socialMediaWorthy: false

Review text: "${reviewText}"

Return ONLY the JSON object, no other text or markdown.`
        }
      ]
    });

    const jsonText = response.content[0].text.trim();

    // Try to parse the JSON
    try {
      // Handle potential markdown code blocks
      let cleanJson = jsonText;
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/```json?\n?/g, '').replace(/```/g, '');
      }
      // Fix common JSON issues - newlines inside strings
      cleanJson = cleanJson.replace(/\n/g, ' ').replace(/\r/g, ' ');
      // Fix unescaped quotes inside strings (common AI mistake)
      cleanJson = cleanJson.trim();
      const parsed = JSON.parse(cleanJson);

      // Enforce word count requirement for social media worthy
      if (wordCount < 50) {
        parsed.socialMediaWorthy = false;
        parsed.quotableSnippet = '';
        parsed.suggestedPlatform = '';
        parsed.suggestedHeadline = '';
      }

      return parsed;
    } catch (parseError) {
      console.error('Failed to parse AI response:', jsonText.substring(0, 200));
      // Return default categorization
      return getDefaultCategorization(reviewText, numericRating);
    }
  } catch (error) {
    console.error('AI categorization error:', error.message);
    // Return default categorization on error
    return getDefaultCategorization(reviewText, numericRating);
  }
}

// Default categorization when AI fails
function getDefaultCategorization(reviewText, starRating) {
  const isPositive = starRating >= 4;
  const isNegative = starRating <= 2;
  const wordCount = (reviewText || '').split(/\s+/).filter(w => w.length > 0).length;

  return {
    sentiment: isPositive ? 'positive' : isNegative ? 'negative' : 'neutral',
    topics: ['quality'],
    quotable: starRating === 5 && reviewText.length > 50,
    quote_snippet: starRating === 5 ? reviewText.substring(0, 150) : '',
    needs_attention: isNegative,
    summary: `${starRating}-star review from customer`,
    // Social media fields - default to not worthy
    storyScore: 1,
    specificityScore: 1,
    emotionalImpact: 1,
    socialMediaWorthy: false,
    quotableSnippet: '',
    suggestedPlatform: '',
    suggestedHeadline: ''
  };
}

// Batch categorize multiple reviews - processes in parallel for speed
async function categorizeReviews(reviews) {
  const results = [];
  const BATCH_SIZE = 5; // Process 5 reviews at a time

  // First, handle reviews without text (no AI needed)
  const reviewsWithText = [];
  for (const review of reviews) {
    const reviewText = review.comment || '';
    const starRating = review.starRating;

    if (!reviewText) {
      results.push({
        ...review,
        categorization: {
          sentiment: starRatingToNumber(starRating) >= 4 ? 'positive' : starRatingToNumber(starRating) <= 2 ? 'negative' : 'neutral',
          topics: [],
          quotable: false,
          quote_snippet: '',
          needs_attention: starRatingToNumber(starRating) <= 2,
          summary: `${starRatingToNumber(starRating)}-star review (no comment)`,
          // Social media fields - reviews without text are never social media worthy
          storyScore: 0,
          specificityScore: 0,
          emotionalImpact: 0,
          socialMediaWorthy: false,
          quotableSnippet: '',
          suggestedPlatform: '',
          suggestedHeadline: ''
        }
      });
    } else {
      reviewsWithText.push(review);
    }
  }

  // Process reviews with text in parallel batches
  for (let i = 0; i < reviewsWithText.length; i += BATCH_SIZE) {
    const batch = reviewsWithText.slice(i, i + BATCH_SIZE);
    console.log(`Categorizing batch ${Math.floor(i/BATCH_SIZE) + 1}/${Math.ceil(reviewsWithText.length/BATCH_SIZE)} (reviews ${i+1}-${Math.min(i+BATCH_SIZE, reviewsWithText.length)} of ${reviewsWithText.length})`);

    const batchPromises = batch.map(async (review) => {
      try {
        const categorization = await categorizeReview(review.comment, review.starRating);
        return { ...review, categorization };
      } catch (error) {
        console.error(`Error categorizing review ${review.reviewId}:`, error.message);
        return {
          ...review,
          categorization: getDefaultCategorization(review.comment, starRatingToNumber(review.starRating))
        };
      }
    });

    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);

    // Small delay between batches to avoid rate limiting
    if (i + BATCH_SIZE < reviewsWithText.length) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  return results;
}

// Generate a response suggestion for a negative review
async function generateResponseSuggestion(reviewText, businessName = 'our team') {
  const client = getClient();

  try {
    const response = await client.messages.create({
      model: 'claude-3-haiku-20240307',
      max_tokens: 300,
      messages: [
        {
          role: 'user',
          content: `Write a professional, empathetic response to this negative customer review. The response should:
1. Thank them for their feedback
2. Acknowledge their concerns
3. Apologize sincerely
4. Offer to make it right
5. Provide contact info for follow-up

Keep it concise (2-3 sentences max). Business name: ${businessName}

Review: "${reviewText}"

Write only the response text, nothing else.`
        }
      ]
    });

    return response.content[0].text.trim();
  } catch (error) {
    console.error('Error generating response suggestion:', error.message);
    return `Thank you for taking the time to share your feedback. We sincerely apologize that your experience didn't meet expectations. Please contact us directly so we can make this right.`;
  }
}

// Analyze review trends
async function analyzeReviewTrends(reviews) {
  const categorizedReviews = reviews.filter(r => r.categorization);

  if (categorizedReviews.length === 0) {
    return null;
  }

  // Calculate stats
  const totalReviews = categorizedReviews.length;
  const positiveCount = categorizedReviews.filter(r => r.categorization.sentiment === 'positive').length;
  const negativeCount = categorizedReviews.filter(r => r.categorization.sentiment === 'negative').length;
  const quotableCount = categorizedReviews.filter(r => r.categorization.quotable).length;
  const needsAttentionCount = categorizedReviews.filter(r => r.categorization.needs_attention).length;

  // Count topics
  const topicCounts = {};
  categorizedReviews.forEach(review => {
    (review.categorization.topics || []).forEach(topic => {
      topicCounts[topic] = (topicCounts[topic] || 0) + 1;
    });
  });

  // Sort topics by frequency
  const topTopics = Object.entries(topicCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([topic, count]) => ({ topic, count, percentage: Math.round(count / totalReviews * 100) }));

  // Count social media worthy reviews
  const socialMediaWorthyCount = categorizedReviews.filter(r => r.categorization.socialMediaWorthy).length;

  return {
    totalReviews,
    sentimentBreakdown: {
      positive: positiveCount,
      negative: negativeCount,
      neutral: totalReviews - positiveCount - negativeCount,
      positivePercent: Math.round(positiveCount / totalReviews * 100),
      negativePercent: Math.round(negativeCount / totalReviews * 100)
    },
    quotableCount,
    needsAttentionCount,
    socialMediaWorthyCount,
    topTopics
  };
}

module.exports = {
  categorizeReview,
  categorizeReviews,
  generateResponseSuggestion,
  analyzeReviewTrends,
  starRatingToNumber
};
