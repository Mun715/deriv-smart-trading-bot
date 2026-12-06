
export default async (request) => {
  if (request.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "POST requests only" }),
      {
        status: 405,
        headers: { "Content-Type": "application/json" }
      }
    );
  }

  // Allow requests only from your deployed bot website.
  const origin = request.headers.get("origin");

  if (origin !== "https://classy-sprinkles-e35d13.netlify.app") {
    return new Response(
      JSON.stringify({ error: "Request origin not allowed" }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" }
      }
    );
  }

  const token = process.env.DERIV_API_TOKEN;
  const appId = process.env.DERIV_APP_ID;

  if (!token || !appId) {
    return new Response(
      JSON.stringify({ error: "Netlify settings missing" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    "Deriv-App-ID": appId,
    Accept: "application/json"
  };

  try {
    // Find available Options accounts.
    const accountsResponse = await fetch(
      "https://api.derivws.com/trading/v1/options/accounts",
      {
        method: "GET",
        headers
      }
    );

    const accountsResult = await accountsResponse.json();

    if (!accountsResponse.ok) {
      return new Response(
        JSON.stringify({
          error: "Could not retrieve Deriv accounts. Check token permissions."
        }),
        {
          status: accountsResponse.status,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    const accounts = Array.isArray(accountsResult.data)
      ? accountsResult.data
      : [accountsResult.data].filter(Boolean);

    const demoAccount = accounts.find(account =>
      account.account_type === "demo" &&
      account.status === "active"
    );

    if (!demoAccount) {
      return new Response(
        JSON.stringify({
          error: "No active demo Options account found."
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Request a short-lived authenticated WebSocket URL.
    const otpResponse = await fetch(
      `https://api.derivws.com/trading/v1/options/accounts/${encodeURIComponent(demoAccount.account_id)}/otp`,
      {
        method: "POST",
        headers
      }
    );

    const otpResult = await otpResponse.json();

    if (!otpResponse.ok || !otpResult.data?.url) {
      return new Response(
        JSON.stringify({
          error: "Could not create demo connection URL."
        }),
        {
          status: otpResponse.status || 502,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Demo account found. Connection URL ready.",
        account_type: demoAccount.account_type,
        currency: demoAccount.currency,
        url: otpResult.data.url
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
      JSON.stringify({
        error: "Unexpected server error while connecting to Deriv."
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
};
