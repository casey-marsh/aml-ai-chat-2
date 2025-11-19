import OpenAI from 'openai';

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

console.log('Client type:', typeof client);
console.log('Has beta?', 'beta' in client);
console.log('Keys:', Object.keys(client).slice(0, 10));

console.log('\nTrying to access vector stores...');
console.log('client.beta:', client.beta);
console.log('client.vectorStores:', (client as any).vectorStores);

async function test() {
  try {
    const result = await (client as any).beta.vectorStores.retrieve('vs_691297651a848191a8bccb18ab6e37f7');
    console.log('Success!', result);
  } catch (e) {
    console.log('Error with beta.vectorStores:', e.message);
  }
  
  try {
    const result = await (client as any).vectorStores.retrieve('vs_691297651a848191a8bccb18ab6e37f7');
    console.log('Success with direct vectorStores!', result);
  } catch (e) {
    console.log('Error with vectorStores:', e.message);
  }
}

test();
