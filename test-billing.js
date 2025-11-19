// Test script to simulate multiple requests and verify billing
// Run with: node test-billing.js

const { trackRequest, getUserUsage } = require('./creditManager.js');

async function testBilling() {
  const testUserId = 'test-user-123';
  
  console.log('🧪 Starting billing test...\n');
  
  // Simulate 105 requests
  for (let i = 1; i <= 105; i++) {
    const result = await trackRequest(testUserId);
    
    if (i % 10 === 0) {
      console.log(`Request ${i}: ${result.type} (remaining: ${result.includedRemaining}, extra: ${result.extraUsed})`);
    }
    
    // Show when we cross the threshold
    if (i === 100 || i === 101) {
      console.log(`\n⚡ Request ${i}: ${result.type.toUpperCase()}`);
      console.log(`   Included remaining: ${result.includedRemaining}`);
      console.log(`   Extra used: ${result.extraUsed}\n`);
    }
  }
  
  // Show final stats
  console.log('\n📊 Final Usage Stats:');
  const usage = await getUserUsage(testUserId);
  console.log(JSON.stringify(usage, null, 2));
  console.log(`\n💰 Expected Stripe charge: $${(usage.extraUsed * 0.50).toFixed(2)}`);
}

testBilling().catch(console.error);
