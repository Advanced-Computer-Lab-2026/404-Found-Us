# Backend

Backend for the University Schedule Management System (CSEN704/DMET706 Advanced Computer Lab project). MERN-stack backend built on Express and MongoDB/Mongoose.

## Tech Stack

| Package | Version | Purpose |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | 26.x | Runtime |
| [Express](https://expressjs.com/) | 5.2.1 | HTTP server / routing |
| [Mongoose](https://mongoosejs.com/) | 9.10.3 | MongoDB ODM; connects to an Atlas replica set for transaction support |
| [express-session](https://www.npmjs.com/package/express-session) | 1.19.0 | Session middleware |
| [connect-mongo](https://www.npmjs.com/package/connect-mongo) | 6.0.0 | MongoDB-backed session store, reuses Mongoose's connection |
| [bcrypt](https://www.npmjs.com/package/bcrypt) | 6.0.0 | Password / OTP hashing |
| [zod](https://zod.dev/) | 4.6.5 | Request validation |
| [nodemailer](https://nodemailer.com/) | 10.0.13 | OTP emails |
| [helmet](https://helmetjs.github.io/) | 8.3.0 | Security headers |
| [express-rate-limit](https://www.npmjs.com/package/express-rate-limit) | 8.7.0 | Rate limiting on sensitive endpoints |
| [morgan](https://www.npmjs.com/package/morgan) | 1.12.1 | Request logging |

Package manager: npm 12.x. Module system: ESM (`"type": "module"`).

## Installation

```bash
npm install
cp .env.example .env   # fill in MONGODB_URI (MongoDB Atlas) and SESSION_SECRET
npm run dev
```

## Environment Variables

eee `.env.example`. Required: `NODE_ENV`, `PORT`, `MONGODB_URI` (MongoDB Atlas connection string — a replica set is required for transactions), `SESSION_SECRET`.
