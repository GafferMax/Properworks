export class OsError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = "OsError";
    this.statusCode = statusCode;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export function formatOsError(err) {
  if (err instanceof OsError) {
    const error =
      err.details !== undefined
        ? { code: err.code, message: err.message, details: err.details }
        : { code: err.code, message: err.message };
    return {
      statusCode: err.statusCode,
      body: { error },
    };
  }
  return {
    statusCode: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "Terjadi kesalahan internal pada server.",
      },
    },
  };
}
