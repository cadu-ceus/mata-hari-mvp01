import "server-only";
import { isDemoMode } from "@/db";

/**
 * The demo accounts live on /demo. With a real database the page only exists
 * while DEMO_ACCESS_CODE is set, so removing the code closes it.
 */
export const demoPageOpen = () => isDemoMode || Boolean(process.env.DEMO_ACCESS_CODE);
