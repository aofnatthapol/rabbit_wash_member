export async function sendAccountEmail(
  apiKey: string, from: string, to: string, subject: string, text: string, idempotencyKey: string,
) {
  const body = JSON.stringify({ from, to: [to], subject, text });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body,
        signal: AbortSignal.timeout(3000),
      });
      await response.body?.cancel();
      if (response.ok) return true;
      if (response.status < 500) return false;
    } catch {
      // The provider may have accepted a request whose response did not arrive.
    }
  }
  return false;
}
