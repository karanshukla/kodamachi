import { Alert, Box, Center, Loader, Paper, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";

import { useSession } from "../api/authService";
import { usePostStats } from "../api/postStatsService";
import { useRemoveResponse, useResponses } from "../api/responseService";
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
  const { data, error } = useResponses(session?.did ?? null);
  const { data: stats } = usePostStats(data?.responses.map((r) => r.post) ?? []);
  const { data: userSettings } = useUserSettings();
  const { mutate: removeResponse, isPending: removing } = useRemoveResponse();
  const [rkeyToRemove, setRkeyToRemove] = useState<string | null>(null);

  const closeModal = () => setRkeyToRemove(null);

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
      <Title order={1} mb="lg">
        {messages.common.shortcuts.responses}
      </Title>

      {data ? (
        data.responses.length > 0 ? (
          <Stack gap="md">
            {data.responses.map((response) => (
              <ResponseCard
                key={response.rkey}
                response={response}
                stats={stats && (stats[response.post] ?? null)}
                profile={session?.profile}
                defaultClientId={userSettings?.defaultClient ?? null}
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
