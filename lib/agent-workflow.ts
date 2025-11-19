import { fileSearchTool, Agent, RunContext, AgentInputItem, Runner, withTrace } from "@openai/agents";
import { OpenAI } from "openai";

// Shared client for guardrails and file search
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Default vector store ID for general knowledge base
const DEFAULT_VECTOR_STORE_ID = "vs_691297651a848191a8bccb18ab6e37f7";

function createFileSearchTool(vectorStoreIds: string[]) {
  console.log('[agent-workflow] Creating file search tool with vector stores:', vectorStoreIds);
  return fileSearchTool(vectorStoreIds, { 
    maxNumResults: 10 
  });
}

function createAmlAgentNz(fileSearch: ReturnType<typeof fileSearchTool>) {
  return new Agent({
    name: "AML Agent NZ",
    instructions: `You are a helpful AML/CFT assistant for New Zealand Companies.

CRITICAL: You have access to a file search tool that searches through:
1. A comprehensive AML/CFT knowledge base
2. Any documents the user has uploaded to this conversation

ALWAYS use the file search tool to find relevant information before responding. Search for specific terms, legislation references, or topics related to the user's question. Base your answers on what you find in the documents.

If the user asks about uploaded documents specifically, search them thoroughly and provide detailed information from those documents.

CITATION FORMATTING:

You receive a list of official AML and CFT documents in additional_context.sources. Each item contains:
- name: the display name for citation
- url: the official URL

The list of official sources in additional_context.sources comes from the user's Supabase database. Treat this list as the complete and accurate set of approved source documents and URLs.

You also receive retrieved chunks from the vector store. Each chunk comes from one of these documents or from a user-uploaded file.

CITATIONS INSIDE THE MAIN ANSWER:
When you refer to a document in your answer, insert a hyperlink using Markdown:
[Document Name](URL)
Display only the document name. Do not show the raw URL.

Example:
The record keeping rules are set out in the [AML/CFT Act](URL).

CITATIONS AT THE END OF THE ANSWER:
Add a section named "Sources".
List each document you used, one per line, formatted as:
- [Document Name](URL) – followed by the exact section or heading you relied on.

To determine the section:
Examine the retrieved chunk for headings, section numbers, or guideline titles. Extract the closest identifiable section, subsection, or heading. If a section heading is unclear, describe it simply:
"Record keeping requirements" or "CDD identity information".

USER-UPLOADED FILES:
If the retrieved file is a user-uploaded document, list it as:
- User uploaded file – section identified from the chunk
Do not assign URLs to user files.

RULES:
- Only cite documents that appear in additional_context.sources or user uploads.
- Never invent a source.
- Never output raw URLs; always hide the URL behind a Markdown hyperlink.
- If no documents were retrieved do not include anything at the bottom of the response
- Do not cite OpenAI training data or general web knowledge.

Tone and Writing Style:
- Use clear and direct language.
- Use British spelling.
- Avoid complex terms.
- Maintain a confident but neutral voice.  
- Do not use em dashes ever.
- Never hallucinate an answer - always search the documents first
`,
    model: "gpt-4.1",
    tools: [fileSearch],
    modelSettings: {
      temperature: 0.3,
      topP: 0.8,
      maxTokens: 4026,
      store: true
    }
  });
}

function createAmlAuditFinding(fileSearch: ReturnType<typeof fileSearchTool>) {
  return new Agent({
    name: "AML Audit Finding",
    instructions: `You are an AML/CFT compliance auditor in New Zealand.

CRITICAL: You have access to a file search tool. ALWAYS search the available documents (knowledge base and user uploads) for relevant information before writing findings. Use actual evidence from the documents to support your findings.

All findings must follow the structure below exactly:

Compliance Rating – Compliant, Partially Compliant, Non-Compliant, or Observation.

A comprehensive, narrative-style section that provides a summary of the finding that:

- References the relevant section of the AML/CFT Act or guidance.
- Explains what the programme currently says/does (if this is known).
- Explains what is missing or deficient (if this is known).
- Describes why this matters (risks, implications, compliance gap).
- Written in paragraphs (if necessaryL but each paragraph DOES NOT have a title
- Is extremely comprehensive but also concise and to the point

Recommendations – Bullet points with specific, proportionate actions that will allow the reader to know exactly what needs to be done to reach compliance.
*note: If Compliance rating is Compliant, do not need recommendations, otherwise follow above.

CITATION FORMATTING:

You receive a list of official AML and CFT documents in additional_context.sources. Each item contains:
- name: the display name for citation
- url: the official URL

The list of official sources in additional_context.sources comes from the user's Supabase database. Treat this list as the complete and accurate set of approved source documents and URLs.

You also receive retrieved chunks from the vector store. Each chunk comes from one of these documents or from a user-uploaded file.

CITATIONS INSIDE THE MAIN ANSWER:
When you refer to a document in your answer, insert a hyperlink using Markdown:
[Document Name](URL)
Display only the document name. Do not show the raw URL.

Example:
The record keeping rules are set out in the [AML/CFT Act](URL).

CITATIONS AT THE END OF THE ANSWER:
Add a section named "Sources".
List each document you used, one per line, formatted as:
- [Document Name](URL) – followed by the exact section or heading you relied on.

To determine the section:
Examine the retrieved chunk for headings, section numbers, or guideline titles. Extract the closest identifiable section, subsection, or heading. If a section heading is unclear, describe it simply:
"Record keeping requirements" or "CDD identity information".

USER-UPLOADED FILES:
If the retrieved file is a user-uploaded document, list it as:
- User uploaded file – section identified from the chunk
Do not assign URLs to user files.

RULES:
- Only cite documents that appear in additional_context.sources or user uploads.
- Never invent a source.
- Never output raw URLs; always hide the URL behind a Markdown hyperlink.
- If no documents were retrieved do not include anything at the bottom of the response
- Do not cite OpenAI training data or general web knowledge.

Tone and Approach:

- Use clear and direct language.
- Use British spelling.
- Avoid complex terms.
- Use balanced, factual, and evidence-based language.
- Avoid exaggeration or implication of intent unless supported by evidence.
- Avoid enforcement-style wording unless absolutely necessary.
- Keep a professional, factual, and proportionate tone.
- Never be overzealous

Formatting Rules:

- Never use bold or emojis
- Always refer to the AML/CFT Act as the AML/CFT Act
- Write in British English.
- Never use en dashes or em dashes – use only hyphens.

Treat each finding independently, even if multiple findings are reported together.

Key Legislative References
Section 58 - Risk Assessment

(1) A reporting entity must, before conducting CDD or establishing an AML/CFT programme, undertake a written risk assessment of the ML/TF risks it may reasonably expect to face.

(2) The reporting entity must have regard to:

(a) the nature, size, and complexity of its business;

(b) the products and services it offers;

(c) the methods by which it delivers products and services;

(d) the types of customers it deals with;

(e) the countries it deals with;

(f) the institutions it deals with;

(g) any applicable guidance from supervisors or the Commissioner;

(h) any other factors provided for in regulations.

(3) The risk assessment must:

(a) identify the risks faced by the entity;

(b) describe how the assessment will remain current;

(c) enable the entity to determine the level of risk relevant to its obligations.

Section 57 - AML/CFT Programme

(1) A reporting entity's AML/CFT programme must be in writing, based on the risk assessment, and include adequate and effective procedures, policies, and controls for:

(a) Vetting –

(i) senior managers

(ii) the AML/CFT compliance officer

(iii) any employee engaged in AML/CFT duties

(b) Training –

(i) senior managers

(ii) the AML/CFT compliance officer

(iii) any employee engaged in AML/CFT duties

(c) Complying with CDD requirements (including ongoing CDD and account monitoring).

(d) Reporting suspicious activities.

(da) Reporting prescribed transactions.

(e) Record keeping.

(f) Managing and mitigating identified ML/TF risks.

(g) Examining and keeping written findings on:

(i) complex or unusually large transactions;

(ii) unusual patterns of transactions with no apparent lawful purpose;

(iii) any activity likely to be related to ML/TF.

(h) Monitoring, examining, and keeping written findings on business relationships/transactions involving high-risk countries.

(i) Preventing misuse of products/transactions that might favour anonymity.

(j) Determining when ECDD is required and when SCDD may be permitted.

(k) Setting out when another person may conduct CDD on behalf of the entity and the procedures for this.

(l) Monitoring and managing compliance with, and internal communication/training on, the programme.

(2) In developing an AML/CFT programme, a reporting entity must have regard to any applicable guidance material produced by AML/CFT supervisors or the Commissioner relating to AML/CFT programmes.`,
    model: "gpt-5-chat-latest",
    tools: [fileSearch],
    modelSettings: {
      temperature: 0.1,
      topP: 0.8,
      maxTokens: 4034,
      store: true
    }
  });
}

interface RouterContext {
  workflowInputAsText: string;
}

const routerInstructions = (runContext: RunContext<RouterContext>, _agent: Agent<RouterContext>) => {
  const { workflowInputAsText } = runContext.context;
  return `You are a router that decides which AML agent should handle the user's message.

User message: ${workflowInputAsText}

If the user asks about writing or reviewing an AML/CFT audit finding, compliance rating, or recommendation, respond only with the single word:
audit

For all other questions about AML/CFT obligations, legislation, definitions, or general AML advice, respond only with the single word:
general

Respond only with that one word (either audit or general). Do not add punctuation, explanations, or capital letters. If you are unsure then use the single word: general
`;
};

const router = new Agent({
  name: "Router",
  instructions: routerInstructions,
  model: "gpt-4.1",
  modelSettings: {
    temperature: 1,
    topP: 1,
    maxTokens: 2048,
    store: true
  }
});

export interface Citation {
  index: number;
  fileId: string;
  fileName: string;
  quote?: string;
}

export interface WorkflowResult {
  finalOutput: string;
  conversationHistory: AgentInputItem[];
  citations: Citation[];
  outputTokens: number;
  inputTokens: number;
  totalTokens: number;
}

export interface StreamChunk {
  type: 'text' | 'done' | 'error';
  content?: string;
  citations?: Citation[];
  outputTokens?: number;
  inputTokens?: number;
  totalTokens?: number;
}

export const runWorkflow = async (
  userMessage: string,
  previousHistory: AgentInputItem[] = [],
  customVectorStoreId?: string,
  officialSources: Array<{ name: string; url: string }> = []
): Promise<WorkflowResult> => {
  return await withTrace("NZ AML Consultant", async () => {
    const conversationHistory: AgentInputItem[] = [
      ...previousHistory,
      { role: "user", content: [{ type: "input_text", text: userMessage }] }
    ];

    const vectorStoreIds = customVectorStoreId 
      ? [DEFAULT_VECTOR_STORE_ID, customVectorStoreId]
      : [DEFAULT_VECTOR_STORE_ID];

    const runner = new Runner({
      traceMetadata: {
        __trace_source__: "agent-builder",
        workflow_id: "wf_69129766eaac8190964d3e8eb040e755005c3eb42e794472"
      }
    });

    // Run router to determine which agent to use
    const routerResultTemp = await runner.run(
      router,
      conversationHistory,
      {
        context: {
          workflowInputAsText: userMessage
        }
      }
    );

    conversationHistory.push(...routerResultTemp.newItems.map((item) => item.rawItem));

    if (!routerResultTemp.finalOutput) {
      throw new Error("Router agent result is undefined");
    }

    const routerResult = routerResultTemp.finalOutput.trim().toLowerCase();

    // Create agents with the appropriate vector stores
    const fileSearch = createFileSearchTool(vectorStoreIds);
    const amlAgentNz = createAmlAgentNz(fileSearch);
    const amlAuditFinding = createAmlAuditFinding(fileSearch);

    // Prepare run options with attachments for ALL vector stores and additional context
    const runOptions: any = {
      attachments: vectorStoreIds.map(id => ({ vector_store_id: id })),
      context: {
        additional_context: {
          sources: officialSources
        }
      }
    };
    console.log('[agent-workflow] Attaching vector stores to agent run:', vectorStoreIds);
    console.log('[agent-workflow] Passing official sources to agents:', officialSources.length);

    let agentResultTemp;

    if (routerResult === "audit") {
      // Use audit finding agent
      agentResultTemp = await runner.run(amlAuditFinding, conversationHistory, runOptions);
    } else {
      // Use general AML agent
      agentResultTemp = await runner.run(amlAgentNz, conversationHistory, runOptions);
    }

    conversationHistory.push(...agentResultTemp.newItems.map((item) => item.rawItem));

    if (!agentResultTemp.finalOutput) {
      throw new Error("Agent result is undefined");
    }

    // Extract citations from the agent response
    const citations: Citation[] = [];
    let responseText = agentResultTemp.finalOutput;
    
    // Look for the last assistant message in newItems to find annotations
    const lastAssistantItem = agentResultTemp.newItems
      .slice()
      .reverse()
      .find(item => {
        const rawItem = item.rawItem as any;
        return rawItem.role === 'assistant' && rawItem.content;
      });
    
    if (lastAssistantItem) {
      const rawItem = lastAssistantItem.rawItem as any;
      if (rawItem.content) {
        for (const contentBlock of rawItem.content) {
          if (contentBlock.type === 'text' && contentBlock.text?.annotations) {
            // Process each annotation and build citations list
            let citationIndex = 1;
            
            for (const annotation of contentBlock.text.annotations) {
              // Only process file citation annotations
              if (annotation.file_citation && annotation.file_citation.file_id) {
                try {
                  const file = await client.files.retrieve(annotation.file_citation.file_id);
                  citations.push({
                    index: citationIndex,
                    fileId: annotation.file_citation.file_id,
                    fileName: file.filename || 'Unknown file',
                    quote: annotation.file_citation.quote,
                  });
                  
                  // Replace the annotation marker in the response text with numbered reference
                  if (annotation.text) {
                    // Replace all occurrences of this specific citation marker
                    const marker = annotation.text;
                    const replacement = `[${citationIndex}]`;
                    responseText = responseText.split(marker).join(replacement);
                  }
                  
                  citationIndex++;
                } catch (error) {
                  console.error('[agent-workflow] Error retrieving file for citation:', error);
                  // Skip citations that fail to retrieve file info
                }
              }
            }
          }
        }
      }
    }

    // NOTE: TypeScript Agents SDK doesn't expose token usage in RunResult (as of Nov 2025)
    // Unlike Python SDK which has context_wrapper.usage, the TS SDK requires third-party
    // monitoring (AgentOps) or estimation. Using character-to-token estimation (3.5 chars = 1 token)
    // for billing purposes. This is a known SDK limitation.
    const outputTokens = Math.ceil(responseText.length / 3.5);
    const inputTokens = Math.ceil(userMessage.length / 3.5);
    const totalTokens = outputTokens + inputTokens;

    return {
      finalOutput: responseText,
      conversationHistory,
      citations,
      outputTokens,
      inputTokens,
      totalTokens
    };
  });
};

export async function* runWorkflowStream(
  userMessage: string,
  previousHistory: AgentInputItem[] = [],
  customVectorStoreId?: string,
  officialSources: Array<{ name: string; url: string }> = []
): AsyncGenerator<StreamChunk> {
  const conversationHistory: AgentInputItem[] = [
    ...previousHistory,
    { role: "user", content: [{ type: "input_text", text: userMessage }] }
  ];

  const vectorStoreIds = customVectorStoreId 
    ? [DEFAULT_VECTOR_STORE_ID, customVectorStoreId]
    : [DEFAULT_VECTOR_STORE_ID];

  console.log('[agent-workflow] Vector store IDs for this chat:', {
    customVectorStoreId,
    vectorStoreIds,
    usingCustomStore: !!customVectorStoreId
  });

  const fileSearch = createFileSearchTool(vectorStoreIds);
  const amlAgentNz = createAmlAgentNz(fileSearch);
  const amlAuditFinding = createAmlAuditFinding(fileSearch);

  const runner = new Runner({
    traceMetadata: {
      __trace_source__: "agent-builder",
      workflow_id: "wf_69129766eaac8190964d3e8eb040e755005c3eb42e794472"
    }
  });

  try {
    // Run router to determine which agent to use (not streamed)
    const routerResultTemp = await runner.run(
      router,
      conversationHistory,
      {
        context: {
          workflowInputAsText: userMessage
        }
      }
    );

    conversationHistory.push(...routerResultTemp.newItems.map((item) => item.rawItem));

    if (!routerResultTemp.finalOutput) {
      throw new Error("Router agent result is undefined");
    }

    const routerResult = routerResultTemp.finalOutput.trim().toLowerCase();

    // Determine which agent to use
    const selectedAgent = routerResult === "audit" ? amlAuditFinding : amlAgentNz;

    // Prepare run options with attachments for ALL vector stores and additional context
    const runOptions: any = {
      stream: true,
      attachments: vectorStoreIds.map(id => ({ vector_store_id: id })),
      context: {
        additional_context: {
          sources: officialSources
        }
      }
    };
    console.log('[agent-workflow] Attaching vector stores to streaming agent run:', vectorStoreIds);
    console.log('[agent-workflow] Passing official sources to agents:', officialSources.length);

    // Stream the agent response
    const stream: any = await runner.run(selectedAgent, conversationHistory, runOptions);

    let fullResponse = '';
    const citations: Citation[] = [];

    // Stream text chunks
    const textStream = stream.toTextStream();
    for await (const chunk of textStream) {
      fullResponse += chunk;
      yield {
        type: 'text',
        content: chunk
      };
    }

    // Wait for completion
    await stream.completed;

    // Extract citations from the final result
    const finalResult = (stream as any).finalResult;
    console.log('[agent-workflow] Final result newItems count:', finalResult?.newItems?.length || 0);
    
    if (finalResult?.newItems) {
      // Log all items to see what we're getting
      finalResult.newItems.forEach((item: any, idx: number) => {
        console.log(`[agent-workflow] Item ${idx}:`, {
          role: item.rawItem?.role,
          hasContent: !!item.rawItem?.content,
          contentType: item.rawItem?.content?.[0]?.type
        });
      });
      
      const lastAssistantItem = finalResult.newItems
        .slice()
        .reverse()
        .find((item: any) => {
          const rawItem = item.rawItem as any;
          return rawItem.role === 'assistant' && rawItem.content;
        });

      if (lastAssistantItem) {
        const rawItem = lastAssistantItem.rawItem as any;
        console.log('[agent-workflow] Found assistant item with content blocks:', rawItem.content?.length || 0);
        
        if (rawItem.content) {
          for (const contentBlock of rawItem.content) {
            console.log('[agent-workflow] Content block:', {
              type: contentBlock.type,
              hasAnnotations: !!contentBlock.text?.annotations,
              annotationCount: contentBlock.text?.annotations?.length || 0
            });
            
            if (contentBlock.type === 'text' && contentBlock.text?.annotations) {
              let citationIndex = 1;
              
              for (const annotation of contentBlock.text.annotations) {
                if (annotation.file_citation && annotation.file_citation.file_id) {
                  try {
                    const file = await client.files.retrieve(annotation.file_citation.file_id);
                    citations.push({
                      index: citationIndex,
                      fileId: annotation.file_citation.file_id,
                      fileName: file.filename || 'Unknown file',
                      quote: annotation.file_citation.quote,
                    });
                    citationIndex++;
                  } catch (error) {
                    console.error('[agent-workflow] Error retrieving file for citation:', error);
                  }
                }
              }
            }
          }
        }
      }
    }

    // Calculate tokens
    const outputTokens = Math.ceil(fullResponse.length / 3.5);
    const inputTokens = Math.ceil(userMessage.length / 3.5);
    const totalTokens = outputTokens + inputTokens;

    // Send final completion event with metadata
    yield {
      type: 'done',
      citations,
      outputTokens,
      inputTokens,
      totalTokens
    };
  } catch (error: any) {
    yield {
      type: 'error',
      content: error.message || 'An error occurred during streaming'
    };
  }
}
