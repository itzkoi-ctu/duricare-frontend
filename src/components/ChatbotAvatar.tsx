import React from 'react';
import duricareChatbotAvatar from '../assets/duricare-chatbot-avatar.png';
import { useLanguage } from '../i18n/useLanguage';
import { t } from '../i18n';

export interface ChatbotAvatarProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'header';
  decorative?: boolean;
  alt?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ChatbotAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-12 h-12',
  xl: 'w-14 h-14',
  header: 'w-7 h-7 sm:w-9 sm:h-9',
};

/**
 * Shared DuriCare AI assistant avatar using the approved speech-bubble asset.
 * Preserves aspect ratio and the bottom-right bubble tail without circular cropping.
 */
export const ChatbotAvatar: React.FC<ChatbotAvatarProps> = ({
  size = 'sm',
  decorative = false,
  alt,
  className = '',
}) => {
  useLanguage();
  const resolvedAlt = decorative ? '' : (alt ?? t('Trợ lý AI DuriCare'));

  return (
    <img
      src={duricareChatbotAvatar}
      alt={resolvedAlt}
      aria-hidden={decorative ? true : undefined}
      width={1254}
      height={1254}
      decoding="async"
      draggable={false}
      className={`${SIZE_CLASSES[size]} aspect-square object-contain shrink-0 block select-none ${className}`}
    />
  );
};

export default ChatbotAvatar;
