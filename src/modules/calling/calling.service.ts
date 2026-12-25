
import { prisma } from "../../config/prisma.js";

export const VALID_STATUSES = [
  "UNCALLED",
  "CALLED",
  "FOLLOW_UP",
  "SIGNED",
  "APPROVED",
] as const;

export type CallingStatus = (typeof VALID_STATUSES)[number];

interface UpdateCallingLeadInput {
  status?: CallingStatus;
  notes?: string | null;
  followUpAt?: Date | null;
}

export async function addBusinessesToCalling(
  businessIds: string[]
) {
  const uniqueIds = [...new Set(businessIds)];

  if (uniqueIds.length === 0) {
    return {
      requested: 0,
      added: 0,
      skipped: 0,
      message: "No businesses were selected.",
    };
  }

  const businesses = await prisma.business.findMany({
    where: {
      id: {
        in: uniqueIds,
      },
      phone: {
        not: null,
      },
    },
    select: {
      id: true,
      name: true,
      phone: true,
    },
  });

  const businessesWithPhones = businesses
    .map((business) => ({
      ...business,
      phone: business.phone?.trim() ?? "",
    }))
    .filter((business) => business.phone.length > 0);

  const existingLeads = await prisma.callingLead.findMany({
    where: {
      OR: businessesWithPhones.map((business) => ({
        businessId: business.id,
        phone: business.phone,
      })),
    },
    select: {
      businessId: true,
      phone: true,
    },
  });

  const existingKeys = new Set(
    existingLeads.map(
      (lead) => `${lead.businessId}:${lead.phone}`
    )
  );

  const newLeads = businessesWithPhones.filter(
    (business) =>
      !existingKeys.has(`${business.id}:${business.phone}`)
  );

  let added = 0;

  if (newLeads.length > 0) {
    const result = await prisma.callingLead.createMany({
      data: newLeads.map((business) => ({
        businessId: business.id,
        phone: business.phone,
        status: "UNCALLED" as const,
      })),
      skipDuplicates: true,
    });

    added = result.count;
  }

  const skipped = uniqueIds.length - added;

  return {
    requested: uniqueIds.length,
    added,
    skipped,
    message:
      added > 0
        ? `${added} business(es) added to the calling list.`
        : "No new businesses were added. They may already exist or have no phone number.",
  };
}

export async function listCallingLeads(
  status?: CallingStatus
) {
  return prisma.callingLead.findMany({
    where: status ? { status } : {},
    include: {
      business: {
        select: {
          id: true,
          name: true,
          website: true,
          industry: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

export async function updateCallingLead(
  id: string,
  input: UpdateCallingLeadInput
) {
  const existing = await prisma.callingLead.findUnique({
    where: {
      id,
    },
  });

  if (!existing) {
    throw new Error("Calling record not found.");
  }

  const data: {
    status?: CallingStatus;
    notes?: string | null;
    followUpAt?: Date | null;
    lastCalledAt?: Date;
  } = {};

  if (input.status !== undefined) {
    data.status = input.status;

    if (
      input.status === "CALLED" ||
      input.status === "FOLLOW_UP"
    ) {
      data.lastCalledAt = new Date();
    }
  }

  if (input.notes !== undefined) {
    data.notes = input.notes;
  }

  if (input.followUpAt !== undefined) {
    data.followUpAt = input.followUpAt;
  }

  return prisma.callingLead.update({
    where: {
      id,
    },
    data,
    include: {
      business: {
        select: {
          id: true,
          name: true,
          website: true,
          phone: true,
        },
      },
    },
  });
}

export async function deleteCallingLead(id: string) {
  const existing = await prisma.callingLead.findUnique({
    where: {
      id,
    },
  });

  if (!existing) {
    throw new Error("Calling record not found.");
  }

  return prisma.callingLead.delete({
    where: {
      id,
    },
  });
}

export function isValidCallingStatus(
  status: string
): status is CallingStatus {
  return VALID_STATUSES.includes(status as CallingStatus);
}
