flowchart TB
subgraph Start[开始]
  A[获取当前时间]
  A --> B
end
subgraph L0[L0 初步想法（概念级）]
  B[收集用户初步想法]
  C[识别设计决策点]
  D{提供三套设计方案}
  E[AskUserQuestion 用户选择]
  F[记录决策到需求规格说明书]
  G[推荐L1模块划分]
  B --> C
  C --> D
  D --> E
  E --> F
  F --> G
  G --> H
end
subgraph L1[L1 功能模块级（宏观级-顺序执行）]
  H[询问用户确认]
  I3[模块C设计]
  subgraph ModuleA[模块A完整流程]
    I1[模块A设计]
    MA1[创建模块文档]
    MA2[L1设计分析]
    MA3{三套设计方案}
    MA4[AskUserQuestion选择]
    MA5[记录决策]
    MA6[用户交互设计]
    MA7[数据流转设计]
    MA8[推荐L2划分]
    MA9[写入文档+总结检验]
    I1 --> MA1
    MA1 --> MA2
    MA2 --> MA3
    MA3 --> MA4
    MA4 --> MA5
    MA5 --> MA6
    MA6 --> MA7
    MA7 --> MA8
    MA8 --> MA9
  end
  subgraph ModuleB[模块B完整流程]
    I2[模块B设计]
    MB1[创建模块文档]
    MB2[L1设计分析]
    MB3{三套设计方案}
    MB4[AskUserQuestion选择]
    MB5[记录决策]
    MB6[用户交互设计]
    MB7[数据流转设计]
    MB8[推荐L2划分]
    MB9[写入文档+总结检验]
    I2 --> MB1
    MB1 --> MB2
    MB2 --> MB3
    MB3 --> MB4
    MB4 --> MB5
    MB5 --> MB6
    MB6 --> MB7
    MB7 --> MB8
    MB8 --> MB9
  end
  H --> I1
  I1 --> I2
  I2 --> I3
  I3 --> IN
end
subgraph L2_L3[L2-L4 递归细化（中观/微观/原子级）]
  IN[模块N设计]
  J[L2子功能级-顺序执行]
  K[L3组件级-顺序执行]
  LL[L4实现级-可选]
  IN --> J
  J --> K
  K --> LL
  LL --> LM
end
subgraph Validate[验证流程（使用子Agent）]
  LM[L5+持续细化-可选]
  N[准备验证任务]
  O[调用验证子Agent]
  P{验证通过?}
  R[修正错误]
  S[额外验证流程]
  LM --> N
  N --> O
  O --> P
  P -->|是| Q
  P -->|否| R
  R --> S
  S --> O
end
subgraph DocGen[标准设计文档集生成]
  Q[进入文档集生成]
  T1[需求类文档]
  T2[设计类文档]
  T3[测试类文档]
  T4[部署运维文档]
  T5[项目管理文档]
  Q --> T1
  T1 --> T2
  T2 --> T3
  T3 --> T4
  T4 --> T5
  T5 --> T6
end
subgraph FinalValidate[最终批量验证（使用子Agent）]
  T6[其他文档]
  U[批量验证子Agent]
  V{全部通过?}
  W[完成✓]
  X[修正+额外验证]
  T6 --> U
  U --> V
  V -->|是| W
  V -->|否| X
  X --> U
end
style Start fill:#e1f5fe
style L0 fill:#fff3e0
style L1 fill:#f3e5f5
style L2_L3 fill:#e8f5e9
style Validate fill:#ffebee
style DocGen fill:#e0f2f1
style FinalValidate fill:#fce4ec
