import "dotenv/config";
import app, { portSchema } from "./app";

if (process.env.VERCEL !== "1") {
  const portResult = portSchema.safeParse(process.env.PORT ?? "3000");

  if (!portResult.success) {
    throw new Error(`Invalid PORT: ${portResult.error.message}`);
  }

  app.listen(portResult.data, () => {
    console.log(`BolKhaata API listening on port ${portResult.data}`);
  });
}

export default app;
