/** Định dạng phản hồi chung, giống ApiResponse.java: { code, message?, result? } */
export const SUCCESS_CODE = 1000;

export function ok(result, message) {
  const body = { code: SUCCESS_CODE };
  if (message) body.message = message;
  if (result !== undefined) body.result = result;
  return body;
}
