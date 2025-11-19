import OpenAI from 'openai';

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const VECTOR_STORE_ID = 'vs_691297651a848191a8bccb18ab6e37f7';

async function inspectVectorStore() {
  try {
    console.log(`\n🔍 Inspecting Vector Store: ${VECTOR_STORE_ID}\n`);
    
    const vectorStore = await (client as any).vectorStores.retrieve(VECTOR_STORE_ID);
    console.log('Vector Store Info:');
    console.log(`  Name: ${vectorStore.name || 'Unnamed'}`);
    console.log(`  Status: ${vectorStore.status}`);
    console.log(`  File Counts:`, vectorStore.file_counts);
    console.log(`  Storage: ${(vectorStore.usage_bytes / 1024 / 1024).toFixed(2)} MB`);
    console.log(`  Created: ${new Date(vectorStore.created_at * 1000).toISOString()}\n`);
    
    console.log('📄 Files in Vector Store:\n');
    
    const files = await (client as any).vectorStores.files.list(VECTOR_STORE_ID);
    
    let fileCount = 0;
    for await (const file of files) {
      fileCount++;
      try {
        const fileDetails = await client.files.retrieve(file.id);
        console.log(`  ✓ ${fileDetails.filename}`);
        console.log(`    ID: ${file.id}`);
        console.log(`    Status: ${file.status}`);
        console.log(`    Size: ${(fileDetails.bytes / 1024).toFixed(2)} KB`);
        console.log(`    Created: ${new Date(fileDetails.created_at * 1000).toISOString()}`);
        console.log('');
      } catch (err: any) {
        console.log(`  ⚠️ File ${file.id}`);
        console.log(`    Status: ${file.status}`);
        console.log(`    Error: ${err.message}`);
        console.log('');
      }
    }
    
    if (fileCount === 0) {
      console.log('  No files found in this vector store.\n');
    } else {
      console.log(`\nTotal files: ${fileCount}\n`);
    }
    
  } catch (error: any) {
    console.error('❌ Error inspecting vector store:', error.message);
    process.exit(1);
  }
}

inspectVectorStore();
