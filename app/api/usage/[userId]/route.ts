import { getUserUsage } from "@/creditManager";

// Admin endpoint to view usage statistics for a user
// userId should be the Wix Member ID
// Example: GET /api/usage/wix-member-abc123
export async function GET(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
): Promise<Response> {
  try {
    const { userId } = await params;

    if (!userId) {
      return new Response(
        JSON.stringify({ error: "Missing userId parameter" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const usage = await getUserUsage(userId);

    return new Response(JSON.stringify(usage), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error fetching user usage:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch usage data" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
