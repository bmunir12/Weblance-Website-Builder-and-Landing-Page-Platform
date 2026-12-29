import { z } from 'zod';
import { emailSchema, idSchema, organizationNameSchema, slugSchema, workspaceNameSchema } from './common';

/** Roles that can be granted through invitation or role change (OWNER is only set via ownership transfer). */
export const assignableOrgRoles = ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'] as const;
export const workspaceRoles = ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'] as const;

export const createOrganizationSchema = z.object({
  name: organizationNameSchema,
  workspaceName: workspaceNameSchema.optional(),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const updateOrganizationSchema = z
  .object({
    name: organizationNameSchema.optional(),
    slug: slugSchema.optional(),
  })
  .refine((value) => value.name !== undefined || value.slug !== undefined, {
    message: 'Provide at least one field to update.',
  });

export const deleteOrganizationSchema = z.object({
  confirmation: z.string().refine((value) => value.trim().length > 0, { message: 'Type the organization name to confirm.' }),
});

export const transferOwnershipSchema = z.object({
  userId: idSchema,
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(assignableOrgRoles),
});

export const createInvitationSchema = z.object({
  email: emailSchema,
  role: z.enum(assignableOrgRoles),
  workspaceId: idSchema.optional(),
  workspaceRole: z.enum(workspaceRoles).optional(),
});

export const createWorkspaceSchema = z.object({
  name: workspaceNameSchema,
  description: z.string().trim().max(200, 'Description must be at most 200 characters.').optional(),
});

export const updateWorkspaceSchema = z
  .object({
    name: workspaceNameSchema.optional(),
    description: z.string().trim().max(200).nullable().optional(),
  })
  .refine((value) => value.name !== undefined || value.description !== undefined, {
    message: 'Provide at least one field to update.',
  });

export const deleteWorkspaceSchema = z.object({
  confirmation: z.string().refine((value) => value.trim().length > 0, { message: 'Type the workspace name to confirm.' }),
});

export const addWorkspaceMemberSchema = z.object({
  userId: idSchema,
  role: z.enum(workspaceRoles),
});

export const updateWorkspaceMemberSchema = z.object({
  role: z.enum(workspaceRoles),
});

export const switchContextSchema = z
  .object({
    organizationId: idSchema.optional(),
    workspaceId: idSchema.optional(),
  })
  .refine((value) => value.organizationId !== undefined || value.workspaceId !== undefined, {
    message: 'Provide an organization or workspace to switch to.',
  });

export const activityQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const acceptInvitationSchema = z.object({}).optional();

export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export type DeleteOrganizationInput = z.infer<typeof deleteOrganizationSchema>;
export type TransferOwnershipInput = z.infer<typeof transferOwnershipSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type DeleteWorkspaceInput = z.infer<typeof deleteWorkspaceSchema>;
export type AddWorkspaceMemberInput = z.infer<typeof addWorkspaceMemberSchema>;
export type UpdateWorkspaceMemberInput = z.infer<typeof updateWorkspaceMemberSchema>;
export type SwitchContextInput = z.infer<typeof switchContextSchema>;
export type ActivityQueryInput = z.infer<typeof activityQuerySchema>;
