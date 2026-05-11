import pino from "pino";
import { APP_CONFIG } from "./config.js";

const transport = APP_CONFIG.isDev
  ? { target: "pino-pretty", options: { colorize: true, translateTime: "SYS:standard" } }
  : undefined;

const logger = pino({ level: "info", transport });

export default logger;
