/** Định dạng phản hồi chung */
export const SUCCESS_CODE = 1000;

export function ok(result, message) {
  const body = { code: SUCCESS_CODE };
  if (message) body.message = message;
  if (result !== undefined) body.result = result;
  return body;
}
