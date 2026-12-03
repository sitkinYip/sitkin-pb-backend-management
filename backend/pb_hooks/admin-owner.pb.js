// This maintenance operation is separate from the business-admin router.
routerAdd("POST", "/api/questions/maintenance/admin-owner", (e) => {
  try {
    const input = e.requestInfo().body;
    const result = require(`${__hooks}/lib/admin-accounts.js`).activateOwner(e.app, input);
    if (result.changed) e.app.logger().info("Business admin owner activated",
      "targetId", result.id, "maintenanceActorId", e.auth.id);
    return e.json(200, result);
  } catch (error) {
    if (error.businessCode)
      return e.json(error.status, { error: { code: error.businessCode, message: error.message } });
    e.app.logger().error("Business admin owner activation failed");
    return e.json(500, { error: { code: "INTERNAL_ERROR", message: "授权失败，请核对当前权限记录" } });
  }
}, $apis.requireAuth("_superusers"), $apis.bodyLimit(1024));
