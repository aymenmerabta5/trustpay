import { handleKnowledgeSearchRequest } from "@repo/api/retrieval";

export const POST = (request: Request): Promise<Response> => handleKnowledgeSearchRequest(request);
