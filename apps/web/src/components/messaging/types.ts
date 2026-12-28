import type {components} from '@/lib/generated-api';

export type MessagingSourceKind = 'cooperation' | 'consultation' | 'creator_invitation';
export type MessagingStatus = 'active' | 'closed';
export type MessagingSourceOut=components['schemas']['MessagingSourceOut'];
export type MessagingConversationOut=components['schemas']['MessagingConversationOut'];
export type MessagingParticipantOut=components['schemas']['MessagingParticipantOut'];
export type MessagingParticipantPage=components['schemas']['MessagingParticipantPage'];
export type MessagingMessageOut=components['schemas']['MessagingMessageOut'];
export type MessagingMessagesPage=components['schemas']['MessagingMessagesPage'];
export type MessagingPage<T> = {
    items: T[];
    total: number;
};
