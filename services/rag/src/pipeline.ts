export type Source={id:string,title:string,source:string,date?:string,language?:string,state?:string};
export async function retrieve(query:string,filters:Record<string,string>={}){
  // Hybrid retrieval contract: vector + keyword + metadata filter + reranking.
  return {query,filters,results:[] as Source[]};
}
