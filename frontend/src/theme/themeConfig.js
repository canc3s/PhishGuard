/**
 * Ant Design 5 全局主题配置
 * 遵循 Ant Design Pro v6 设计语言：清新留白、高对比度层级、统一圆角与阴影体系。
 */
export const antdThemeConfig = {
  token: {
    colorPrimary: '#1677ff',
    colorSuccess: '#52c41a',
    colorWarning: '#faad14',
    colorError: '#ff4d4f',
    colorInfo: '#1677ff',

    // 中性色与画布底色
    colorBgLayout: '#f5f7fa',
    colorBgContainer: '#ffffff',
    colorBorderSecondary: '#f0f2f5',
    colorTextHeading: '#141414',
    colorText: '#262626',
    colorTextSecondary: '#595959',
    colorTextTertiary: '#8c8c8c',

    // 圆角体系
    borderRadius: 8,
    borderRadiusLG: 12,
    borderRadiusSM: 6,

    // 字体
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif",
    fontSize: 14,

    // 柔和阴影
    boxShadowSecondary:
      '0 6px 16px 0 rgba(0, 0, 0, 0.08), 0 3px 6px -4px rgba(0, 0, 0, 0.05), 0 9px 28px 8px rgba(0, 0, 0, 0.03)',
  },
  components: {
    Layout: {
      headerBg: 'rgba(255, 255, 255, 0.88)',
      headerHeight: 56,
      headerPadding: '0 24px',
      siderBg: '#ffffff',
      bodyBg: '#f5f7fa',
      triggerBg: '#ffffff',
      triggerColor: '#595959',
    },
    Menu: {
      itemBg: 'transparent',
      subMenuItemBg: 'transparent',
      itemBorderRadius: 8,
      itemMarginInline: 10,
      itemMarginBlock: 2,
      itemHeight: 38,
      itemSelectedBg: '#e6f4ff',
      itemSelectedColor: '#1677ff',
      itemHoverBg: '#f5f7fa',
      groupTitleColor: '#8c8c8c',
      groupTitleFontSize: 12,
    },
    Card: {
      borderRadiusLG: 12,
      paddingLG: 20,
      headerFontSize: 15,
      headerHeight: 52,
    },
    Table: {
      headerBg: '#fafafa',
      headerColor: '#595959',
      headerSplitColor: 'transparent',
      borderColor: '#f0f2f5',
      rowHoverBg: '#f5f9ff',
      cellPaddingBlock: 12,
      cellPaddingInline: 16,
      cellPaddingBlockSM: 9,
      cellPaddingInlineSM: 12,
    },
    Tabs: {
      itemSelectedColor: '#1677ff',
      inkBarColor: '#1677ff',
      horizontalItemPadding: '10px 0',
    },
    Button: {
      primaryShadow: '0 2px 6px rgba(22, 119, 255, 0.24)',
      defaultShadow: 'none',
    },
    Tag: {
      borderRadiusSM: 6,
    },
    Statistic: {
      titleFontSize: 13,
      contentFontSize: 24,
    },
    Modal: {
      borderRadiusLG: 12,
      titleFontSize: 16,
    },
    Drawer: {
      paddingLG: 24,
    },
    Input: {
      activeShadow: '0 0 0 2px rgba(22, 119, 255, 0.12)',
    },
  },
}
