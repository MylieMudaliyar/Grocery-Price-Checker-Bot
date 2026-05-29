# Grocery Price Checker Bot

A real-time grocery price comparison tool that searches **Blinkit** and **Zepto** simultaneously and shows you the cheapest option — available as a web app and a WhatsApp bot.

---

## Features

- **Real-time prices** scraped live via Apify actors
- **Two platforms compared** — Blinkit and Zepto side by side
- **Location-aware** — pick a city or enter a 6-digit pincode for region-specific prices
- **Cart total** — see which platform is cheapest for your full list
- **Order links** — tap "Order →" to go straight to the winning platform
- **WhatsApp bot** — compare prices without opening a browser
- **Interactive demo** — guided walkthrough on first visit
- **Input validation** — rejects non-grocery inputs (numbers, random letters)
- **Relevance filtering** — only shows products that actually match your search

---

## How It Works

1. **Pick your location** — choose a city or type your pincode
2. **Type your grocery list** — comma-separated (e.g. `milk, eggs, bread, onions`)
3. **Get results** — prices from Blinkit and Zepto fetched in parallel
4. **Order** — tap the "Order →" button next to the cheapest platform

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS |
| Backend | Next.js API Routes (serverless) |
| Scraping | [Apify](https://apify.com) actors |
| WhatsApp | Meta WhatsApp Business Cloud API |
| Deployment | Vercel |

### Apify Actors Used

| Platform | Actor |
|---|---|
| Blinkit | `krazee_kaushik/blinkit-product-results-scraper` |
| Zepto | `shahidirfan/zepto-product-scraper` |

---

## Project Structure

```
├── app/
│   ├── page.tsx              # WhatsApp-style chat UI
│   ├── layout.tsx            # Root layout with viewport config
│   └── api/
│       ├── search/route.ts   # POST /api/search — price comparison endpoint
│       └── webhook/route.ts  # GET/POST /api/webhook — WhatsApp webhook
├── lib/
│   ├── types.ts              # Shared TypeScript types
│   ├── platforms.ts          # Platform configs, normalizers, city list
│   ├── search.ts             # Apify actor runner + relevance filtering
│   ├── bot.ts                # WhatsApp bot conversation logic
│   └── whatsapp.ts           # WhatsApp Cloud API helpers
```

---

## Local Development

### 1. Clone and install

```bash
git clone https://github.com/MylieMudaliyar/Grocery-Price-Checker-Bot.git
cd Grocery-Price-Checker-Bot
npm install
```

### 2. Set up environment variables

Create a `.env.local` file in the root:

```env
APIFY_TOKEN=your_apify_token

# WhatsApp Cloud API (Meta)
WHATSAPP_TOKEN=your_whatsapp_token
WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
WHATSAPP_VERIFY_TOKEN=your_verify_token
```

- Get your Apify token at [console.apify.com](https://console.apify.com)
- Get WhatsApp credentials from [Meta for Developers](https://developers.facebook.com)

### 3. Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## WhatsApp Bot Commands

| Message | Action |
|---|---|
| `hi` / `hello` / `start` | Start or restart the bot |
| `milk, eggs, bread` | Search prices for those items |
| `/location` | Change your city or pincode |
| `/end` / `bye` | End the chat session |

---

## Deployment

Deployed on Vercel. Set the four environment variables above in your Vercel project settings, then:

```bash
npx vercel --prod
```

For WhatsApp, point your webhook URL to `https://your-domain.vercel.app/api/webhook` in the Meta developer dashboard and subscribe to the `messages` field.

---

## Notes

- Sessions are stored in-memory — they reset on serverless cold starts. For production at scale, replace the `Map` in `lib/bot.ts` with Redis.
- The WhatsApp access token from Meta expires every 24 hours unless you set up a permanent System User token via Meta Business Suite.
