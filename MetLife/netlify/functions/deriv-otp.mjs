
export default async (request) => {
  if (request.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "POST requests only" }),
      { status: 405 }
    );
  }

  const token = process.env.DERIV_API_TOKEN;
  const appId = process.env.DERIV_APP_ID;
  const accountId = process.env.DERIV_DEMO_ACCOUNT_ID;

  if (!token || !appId || !accountId) {
    return new Response(
      JSON.stringify({
        error: "Netlify environment settings are missing"
      }),
      { status: 500 }
    );
  }

  try {
    const response = await fetch(
      `https://api.derivws.com/trading/v1/options/accounts/${accountId}/otp`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Deriv-App-ID": appId
        }
      }
    );

    const result = await response.json();

    if (!response.ok) {
      return new Response(
        JSON.stringify({
          error: "Deriv authentication failed",
          details: result.errors?.[0]?.message || "Request rejected"
        }),
        { status: response.status }
      );
    }

    return new Response(
      JSON.stringify({
        url: result.data.url,
        message: "Demo connection URL created"
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: "Connection request failed" }),
      { status: 500 }
    );
  }
};
