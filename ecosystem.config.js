const path = require("path");
const root = __dirname;

module.exports = {
  apps: [
    {
      name: "commodities-bot-backend",
      script: "/usr/bin/node",
      args: "/root/commodities-bot/backend/node_modules/.bin/tsx src/index.ts",
      cwd: path.join(root, "backend"),
      watch: false,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      env: {
        NODE_ENV: "production",
        PORT: "8083",
        PAPER_TRADING: "true",
        STRATEGY_ENABLED: "true",
        ALPHAVANTAGE_API_KEY: "",
        TELEGRAM_BOT_TOKEN: "",
        TELEGRAM_CHAT_ID: "",
      },
    },
    {
      name: "commodities-bot-dashboard",
      script: "/usr/bin/node",
      args: "/root/commodities-bot/dashboard/node_modules/.bin/next start -p 3083",
      cwd: path.join(root, "dashboard"),
      watch: false,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      env: {
        NODE_ENV: "production",
        NEXT_PUBLIC_API_URL: "http://localhost:8083",
      },
    },
  ],
};
