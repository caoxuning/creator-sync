import type { components } from './generated-api';

export type User = components['schemas']['UserOut'];
export type Workspace = components['schemas']['WorkspaceOut'];
export type Member = components['schemas']['app__schemas__MemberOut'];
export type Invitation = components['schemas']['InvitationOut'];
export type InvitationPreview = components['schemas']['InvitationPreview'];
export type InvitationIssued = components['schemas']['InvitationIssued'];
export type WorkspaceList = components['schemas']['Items_WorkspaceOut_'];
export type MemberList = components['schemas']['Items_MemberOut_'];
export type InvitationList = components['schemas']['Items_InvitationOut_'];
export type Role = Member['role'];
export type WorkspaceKind = Workspace['kind'];
