import {
  ActionIcon,
  Alert,
  Box,
  Center,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconRefresh } from "@tabler/icons-react";
import { useState } from "react";

import { useSession } from "../api/authService";
import { usePostStats } from "../api/postStatsService";
import {
  usePinResponse,
  useRemoveResponse,
  useResponses,
  type PostedResponse,
} from "../api/responseService";
import { useUserSettings } from "../api/settingsService";
import { ConfirmationModal } from "../components/ConfirmationModal";
import { Mascot } from "../components/Mascot";
import { ResponseCard } from "../components/responses/ResponseCard";
import { useTranslations } from "../lib/i18n";
import { resolveApiErrorMessage } from "../lib/i18n/apiErrors";
import { usePageTitle } from "../lib/usePageTitle";
import * as styles from "./Responses.styles";

export default function Responses() {
  const messages = useTranslations();
  const copy = messages.responsesPage;
  usePageTitle(messages.common.shortcuts.responses);
  const { data: session, isLoading: sessionLoading } = useSession();
  const { data, error, isFetching, refetch } = useResponses(session?.did ?? null);
  const postStats = usePostStats(data?.responses.map((r) => r.post) ?? []);
  const { data: userSettings } = useUserSettings();
  const { mutate: removeResponse, isPending: removing } = useRemoveResponse();
  const { mutate: pinResponse, isPending: pinning, variables: pinChange } = usePinResponse();
  const [rkeyToRemove, setRkeyToRemove] = useState<string | null>(null);

  const refresh = () => {
    refetch();
    postStats.refetch();
  };

  const closeModal = () => setRkeyToRemove(null);

  const togglePin = ({ rkey, pinned }: PostedResponse) =>
    pinResponse(
      { rkey, pinned: !pinned },
      {
        onError: (err) =>
          notifications.show({
            title: copy.pinErrorTitle,
            message: resolveApiErrorMessage(err, messages),
            color: "red",
          }),
      }
    );

  const confirmRemove = () => {
    removeResponse(rkeyToRemove!, {
      onError: (err) =>
        notifications.show({
          title: copy.removeErrorTitle,
          message: resolveApiErrorMessage(err, messages),
          color: "red",
        }),
      onSettled: closeModal,
    });
  };

  if (!sessionLoading && !session?.isLoggedIn) {
    return (
      <Alert color="red" title={messages.messagesPage.notLoggedInTitle}>
        {copy.notLoggedInMessage}
      </Alert>
    );
  }

  return (
    <Box maw={720}>
      <Group justify="space-between" wrap="nowrap" mb="lg">
        <Title order={1}>{messages.common.shortcuts.responses}</Title>
        <Tooltip label={copy.refresh} withArrow position="left" openDelay={500}>
          <ActionIcon
            variant="subtle"
            size="lg"
            aria-label={copy.refresh}
            loading={isFetching || postStats.isFetching}
            onClick={refresh}
          >
            <IconRefresh size={20} stroke={1.5} />
          </ActionIcon>
        </Tooltip>
      </Group>

      {data ? (
        data.responses.length > 0 ? (
          <Stack gap="md">
            {data.responses.map((response) => (
              <ResponseCard
                key={response.rkey}
                response={response}
                stats={postStats.data && (postStats.data[response.post] ?? null)}
                profile={session?.profile}
                defaultClientId={userSettings?.defaultClient ?? null}
                pinning={pinning && pinChange.rkey === response.rkey}
                onTogglePin={() => togglePin(response)}
                onRemove={() => setRkeyToRemove(response.rkey)}
              />
            ))}
          </Stack>
        ) : (
          <Paper withBorder p={40} ta="center">
            <Mascot pose="empty-handed" size={148} style={{ marginBottom: 16 }} />
            <Text fw={600} fz={18}>
              {data.available ? copy.emptyTitle : copy.unavailableTitle}
            </Text>
            <Text c="dimmed" fz={14} mt={6} maw={340} mx="auto" style={styles.emptyBody}>
              {data.available ? copy.emptyBody : copy.unavailableBody}
            </Text>
          </Paper>
        )
      ) : error ? (
        <Alert color="red" title={messages.common.errorTitle}>
          {resolveApiErrorMessage(error, messages)}
        </Alert>
      ) : (
        <Center>
          <Loader size="lg" />
        </Center>
      )}

      <ConfirmationModal
        opened={rkeyToRemove !== null}
        onClose={closeModal}
        onConfirm={confirmRemove}
        title={copy.removeConfirmTitle}
        message={copy.removeConfirmMessage}
        confirmLabel={copy.remove}
        destructive
        loading={removing}
      />
    </Box>
  );
}
