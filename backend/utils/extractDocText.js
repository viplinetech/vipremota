// extractDocText.js
// Pulls plain text out of an uploaded PDF, Word (.docx) or .txt file so it
// can be stored as a knowledge base article and fed to the AI FAQ system.

const extractDocText = async (buffer, mimetype, filename = '') => {
  const ext = (filename.split('.').pop() || '').toLowerCase();

  if (mimetype === 'application/pdf' || ext === 'pdf') {
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buffer);
    return data.text;
  }

  if (
    mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === 'docx'
  ) {
    const mammoth = require('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  if (mimetype === 'text/plain' || ext === 'txt') {
    return buffer.toString('utf-8');
  }

  throw new Error('Unsupported file type. Please upload a PDF, .docx, or .txt file.');
};

module.exports = { extractDocText };
