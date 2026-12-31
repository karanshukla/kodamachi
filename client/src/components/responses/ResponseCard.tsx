import {
  ActionIcon,
  Anchor,
  Avatar,
  Box,
  Group,
  Paper,
  Text,
  Tooltip,
  VisuallyHidden,
} from "@mantine/core";
import {
  IconHeart,
  IconMessageCircle,
  IconPin,
  IconPinned,
  IconRepeat,
  IconTrash,
} from "@tabler/icons-react";

import type { UserProfile } from "../../api/authService";
import type { PostStats } from "../../api/postStatsService";
import type { PostedResponse } from "../../api/responseService";
import { formatTimestamp } from "../../lib/formatTimestamp";
import { useLocale, useTranslations } from "../../lib/i18n";
import { initialsOf } from "../../lib/initials";
import { useNumberFormat } from "../../lib/useNumberFormat";
import { clientDestinationFor } from "../../lib/waypointClients";
import { postWaypointTargetFor } from "../../lib/waypointTarget";
import { avatarFallback } from "../../styles/tokens";
import * as styles from "./ResponseCard.styles";

interface ResponseCardProps {
  response: PostedResponse;
  /** Null when Bluesky no longer has the post, undefined when it has not said. */
  stats: PostStats | null | undefined;
  profile: UserProfile | null | undefined;
  defaultClientId: string | null;
  pinning: boolean;
  onTogglePin: () => void;
  onRemove: () => void;
}

export function ResponseCard({
  response,
  stats,
  profile,
  defaultClientId,
  pinning,
  onTogglePin,
  onRemove,
}: ResponseCardProps) {
  const { responsesPage: copy, openInPicker } = useTranslations();
  const locale = useLocale();
  const pinLabel = response.pinned ? copy.unpin : copy.pin;
  const removeLabel = response.pinned ? copy.unpinToRemove : copy.remove;
  const name = profile?.displayName || profile?.handle;
  const destination = clientDestinationFor(
    postWaypointTargetFor(response.post, profile?.handle),
    defaultClientId
  );

  return (
    <Paper withBorder p="md" component="article">
      <Text fw={600} style={styles.question}>
        {response.question}
      </Text>
      <Group align="flex-start" wrap="nowrap" gap="sm" mt="md">
        <Avatar src={profile?.avatar} alt="" size={36} styles={avatarFallback}>
          {initialsOf(name)}
        </Avatar>
        <Box style={styles.answerColumn}>
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Box style={styles.answerColumn}>
              <Text fw={600} fz={14} truncate>
                {name}
              </Text>
              <Text fz={12} c="dimmed">
                {formatTimestamp(response.createdAt, locale)}
              </Text>
            </Box>
            <Group gap={2} wrap="nowrap">
              <Tooltip label={pinLabel} withArrow position="left" openDelay={500}>
                <ActionIcon
                  variant="subtle"
                  size="lg"
                  aria-label={pinLabel}
                  loading={pinning}
                  onClick={onTogglePin}
                >
                  {response.pinned ? <IconPinned size={18} /> : <IconPin size={18} stroke={1.5} />}
                </ActionIcon>
              </Tooltip>
              <Tooltip label={removeLabel} withArrow position="left" openDelay={500}>
                <ActionIcon
                  variant="subtle"
                  color="danger"
                  size="lg"
                  aria-label={removeLabel}
                  aria-disabled={response.pinned}
                  style={response.pinned ? styles.disabledButton : undefined}
                  onClick={response.pinned ? undefined : onRemove}
                >
                  <IconTrash size={18} stroke={1.5} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          <Text mt={6} style={styles.answer}>
            {response.answer}
          </Text>
          <Group gap="md" mt="sm">
            {stats && (
              <>
                <Stat icon={IconHeart} label={copy.likes} count={stats.likes} />
                <Stat icon={IconRepeat} label={copy.reposts} count={stats.reposts} />
                <Stat icon={IconMessageCircle} label={copy.replies} count={stats.replies} />
              </>
            )}
            {stats === null && (
              <Text fz={14} c="dimmed">
                {copy.postUnavailable}
              </Text>
            )}
            {destination && (
              <Anchor href={destination.url} target="_blank" rel="noreferrer" fz={14}>
                {openInPicker.openInLabel(destination.name)}
              </Anchor>
            )}
          </Group>
        </Box>
      </Group>
    </Paper>
  );
}

function Stat({
  icon: Icon,
  label,
  count,
}: {
  icon: typeof IconHeart;
  label: string;
  count: number;
}) {
  const formatNumber = useNumberFormat();
  return (
    <Group gap={4} wrap="nowrap" c="dimmed" title={label}>
      <Icon size={16} stroke={1.5} aria-hidden />
      <Text fz={14}>
        <VisuallyHidden>{label} </VisuallyHidden>
        {formatNumber(count)}
      </Text>
    </Group>
  );
}
