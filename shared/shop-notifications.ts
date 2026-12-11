export const shopNotificationTopics = [
  { value: 1, label: "สมาชิกสมัครใหม่" },
  { value: 2, label: "ให้แต้มสมาชิก" },
  { value: 4, label: "แลกรางวัล" },
] as const;

export const allShopNotificationTopics = shopNotificationTopics.reduce((mask, topic) => mask | topic.value, 0);
