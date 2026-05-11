// ---------------------------------------------------------------------------
// Database-backed job status store using Prisma
// ---------------------------------------------------------------------------
import prismaPkg from "@prisma/client";

const { PrismaClient } = prismaPkg;

const prisma = new PrismaClient();

/**
 * Create a new job entry.
 * @param {string} jobId
 * @param {string} bugId
 */
export async function createJob(jobId, bugId) {
  await prisma.job.create({
    data: { jobId, bugId },
  });
}

/**
 * Merge partial fields into an existing job.
 * @param {string} jobId
 * @param {object} fields
 */
export async function updateJob(jobId, fields) {
  try {
    await prisma.job.update({
      where: { jobId },
      data: fields,
    });
  } catch (err) {
    // Gracefully handle if job doesn't exist
  }
}

/**
 * Retrieve a job by ID.
 * @param {string} jobId
 * @returns {object|null}
 */
export async function getJob(jobId) {
  return await prisma.job.findUnique({
    where: { jobId },
  });
}
