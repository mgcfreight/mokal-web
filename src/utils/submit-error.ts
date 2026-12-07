import axios from "axios";
import { toast } from "react-toastify";

export const CAPTCHA_FAILED_MESSAGE =
  "Please complete the verification and try again.";
const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

/**
 * Shows a toast for a failed public form submission.
 *
 * A 403 from the /platform form endpoints means the CAPTCHA token was missing,
 * invalid, expired or already used (mokal-backend#519).
 */
export function toastSubmitError(error: unknown) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 403) {
      toast.error(CAPTCHA_FAILED_MESSAGE);
      return;
    }
    const message = error.response?.data?.message;
    if (Array.isArray(message) && message.length > 0) {
      toast.error(String(message[0]));
      return;
    }
    if (typeof message === "string" && message) {
      toast.error(message);
      return;
    }
  }
  toast.error(GENERIC_ERROR_MESSAGE);
}
