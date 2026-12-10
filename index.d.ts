declare function split(str: string, limit?: number): string[];
declare namespace split {
  function splitReverse(str: string, limit?: number): string[];
  function count(str: string): number;
  function truncateUtf8(str: string, maxBytes: number): string;
}
export = split;
