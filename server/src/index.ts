import "../../_base/server/config.js";
import express from "express";
import cors from "cors";
import { connectDB } from "../../_base/server/db.js";
import compression from "compression";
import pagesRouter from "./routers/pages.routers.js";

import trackerRouter from "./routers/tracker.routers.js";
import guestsRouter from "./routers/guests.routers.js";
import { tgbots } from "./controllers/tgbots/TgBots.js";
import chatsRouter from "./routers/chats.routers.js";
import statisticsRouter from "./routers/statistics.routers.js";
import serverRouter from "./routers/server.routers.js";
import companyRouter from "./routers/company.routers.js";
import projectRouter from "./routers/project.routers.js";
import redirectRouter from "./routers/redirect.routers.js";
import Project from "./models/Project.js";
import { initGuestCleanupCron } from "./services/guestCleanup.service.js";
import { initHourlyProcessorCron } from "./services/hourlyProcessor.service.js";

const app = express();

const port = process.env.PORT || 8080;

const allowedOrigins = process.env.CLIENT_URL?.split(",") || [];
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      Project.exists({ allowedOrigins: origin })
        .then((exists) => {
          if (exists) {
            callback(null, true);
          } else {
            callback(new Error("Not allowed by CORS"));
          }
        })
        .catch(() => callback(new Error("Not allowed by CORS")));
    },
    credentials: true,
  }),
);

app.get("/", (_req, res) => {
  res.send("работаю");
});
app.use(compression());
app.use(express.json());

app.use("/api/tracker", trackerRouter);
app.use("/api/guests", guestsRouter);
app.use("/api/chats", chatsRouter);
app.use("/api/statistics", statisticsRouter);
app.use("/api/server", serverRouter);
app.use("/api/pages", pagesRouter);
app.use("/api/companies", companyRouter);
app.use("/api/projects", projectRouter);
app.use("/api/redirects", redirectRouter);

// app.use('/api/users', userRoutes);
// app.use('/api/auth', authRoutes);

// маршрут для Telegram webhook
app.post("/tgbots_user_webhook", (req, res) => {
  const mode = req.query.mode as string;
  const bot = tgbots.botRegistry.get(mode);

  if (!bot) {
    res.status(400).send(`Unknown bot mode: ${mode}`);
    return;
  }

  bot.handleUpdate(req.body, res);
});

app.listen(port, () => {
  console.log(`Server is running at http://localhost:${port}`);
  connectDB();
  initGuestCleanupCron();
  initHourlyProcessorCron();
});
