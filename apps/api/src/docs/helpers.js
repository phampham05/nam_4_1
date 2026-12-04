/** Hàm tiện ích viết tài liệu OpenAPI ngắn gọn */
export const jsonBody = (properties, required = []) => ({
  required: true,
  content: { 'application/json': { schema: { type: 'object', properties, required } } },
});

export const secured = [{ bearerAuth: [] }];

export const stdResponses = (extra = {}) => ({
  200: { description: 'Thành công: { code: 1000, result }' },
  ...Object.fromEntries(Object.entries(extra).map(([status, description]) => [status, { description }])),
});

export const pathParam = (name, description) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
});
