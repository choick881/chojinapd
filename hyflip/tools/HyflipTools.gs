/**
 * HY FLIP 자동 점검 도구 (HyflipTools.gs)
 * ───────────────────────────────────────────────────────────────
 * 신청 모듈과 같은 Apps Script 프로젝트에 붙여넣어 씁니다. (Code.gs의 함수를 그대로 호출)
 * 편집기 위쪽 함수 목록에서 고르고 ▶실행:
 *
 *   [테스트 사본]  시트 이름에 '테스트'가 있어야 동작
 *     1) prepareTestCopy   테스트 PDF 폴더·설정값·테스트 과목 4줄·접수안내 문구 입력 + setup
 *     2) runSelfTest       실제 구글 환경에서 샘플 4건 제출·PDF·메일·심의 메일·시트 수식 점검 → '자동점검' 탭
 *     3) cleanupSelfTest   점검으로 생긴 신청 행·신청상세·PDF 정리 (결과 탭은 남김)
 *
 *   [실제 시트]    시트 이름에 '테스트'가 없어야 동작
 *     4) prepareRealSheet  실제 PDF 폴더·2027-1 실제 설정값·접수안내 문구 입력 + setup
 *
 *   [어디서나]
 *     5) importPaperApps   '공문가져오기' 탭(교수이메일 | 데이터(JSON) | 결과)의 공문 접수 신청서를
 *                          그 교수님의 (미제출) 임시저장으로 만듦 → 교수님이 열어 확인·동의·제출
 *
 * 이 파일은 scripts/build-tools.js가 tools/HyflipTools.template.gs와 비식별 샘플 4건으로 만듭니다. 직접 고치지 마세요.
 */

const HT_SAMPLES = [{"label":"샘플A_문화산업회계","courseRow":["2027-1","TEST0001","01","문화산업의회계및세무","Accounting & Taxation","경영학과","3","1","테스트교수A"],"data":{"consent":{"required":true,"optional":true,"at":""},"basic":{"semester":"2027-1","courseCode":"TEST0001","section":"01","nameKo":"문화산업의회계및세무","nameEn":"Accounting & Taxation","dept":"경영학과","grade":"1","majorType":"전공선택","credits":3,"prof":"테스트교수A","org":"경영대학 경영학과","position":"조교수","phone":"010-0000-0001","classType":"Smart-F","creditPlan":"3학점(온1.5+오1.5)","devType":"신규","videoWeeks":13,"shootType":"셀프스튜디오","courseManual":false},"overview":{"purpose":"문화산업은 영화, 드라마, 음악, 게임, 공연, 전시, 플랫폼 등 다양한 분야에서 빠르게 성장하고 있으며, 콘텐츠 제작비, IP, 로열티, 수익배분, 구독매출, ESG 공시 등 일반 산업과 다른 회계 이슈가 많이 발생한다. 본 교과목은 학생들이 문화산업 기업의 재무제표와 회계정보를 이해하고, 콘텐츠 비즈니스의 수익구조와 비용구조를 분석할 수 있도록 하는 데 목적이 있다. 특히 문화산업 분야의 경영자, 기획자, 회계·재무 담당자에게 필요한 실무적 회계역량을 기르는 데 필요성이 있다.","features":"본 교과목은 기초회계 지식이 부족한 학생도 수강할 수 있도록 초반 3주에 재무제표, 수익·비용 인식, 자산화와 비용화 등 핵심 회계개념을 먼저 다룬다. 이후 영화·드라마, 음악·엔터테인먼트, 게임, 공연·전시 등 문화산업별 사례를 중심으로 회계 이슈를 학습한다. 또한 단순한 회계처리 설명에 그치지 않고, 프로젝트 손익분석, 재무제표 분석, ESG 공시까지 연결하여 문화산업 경영 의사결정에 활용할 수 있다는 장점이 있다.","effects":"스마트러닝 방식으로 운영할 경우 학생들은 온라인 콘텐츠를 통해 기초회계 개념을 반복 학습하고, 오프라인 또는 실시간 수업에서는 사례분석과 토론에 집중할 수 있다. 영상, 퀴즈, 재무제표 분석 실습, 산업별 사례자료를 활용함으로써 학생들의 이해도와 참여도를 높일 수 있다. 또한 관심 산업별로 학습자료를 선택적으로 탐색할 수 있어 자기주도학습이 가능하다.","summaryKo":"이 과목은 영화, 드라마, 음악, 게임, 공연, 전시, 플랫폼 등 문화산업에서 발생하는 주요 회계 이슈를 다루는 과목이다. 기초회계 개념을 바탕으로 수익인식, 제작비 회계, 무형자산과 IP, 로열티와 수익배분, 프로젝트 손익분석, 재무제표 분석, ESG 공시 등을 학습한다.","summaryEn":"This course studies key accounting issues in film, drama, music, games, performing arts, exhibitions, and digital platforms. It begins with fundamental accounting concepts and then explores revenue recognition, content production costs, intangible assets and intellectual property, royalties and revenue-sharing arrangements, project profitability analysis, financial statement analysis, and ESG-related disclosure.","goals":"- 문화산업 기업의 재무제표와 주요 회계 항목을 이해할 수 있다.\n- 콘텐츠 판매, 구독, 광고, 라이선스, 로열티 등 다양한 수익모델의 회계처리를 설명할 수 있다.\n- 제작비, 개발비, 무형자산, IP, 손상차손 등 문화산업 특유의 회계 이슈를 분석할 수 있다.\n- 영화·드라마, 음악, 게임, 공연·전시 산업의 수익구조와 비용구조를 회계 관점에서 비교할 수 있다.\n- 프로젝트별 손익분석과 재무제표 분석을 통해 경영성과와 리스크를 평가할 수 있다.\n- ESG와 회계정보가 지속가능성, 투명성, 기업가치에 미치는 영향을 이해할 수 있다."},"strategy":{"pre":"수업 전 학습은 핵심 이론과 개념에 대한 사전 이해를 목적으로 한다. 학생들은 제공된 동영상 강의를 통해 해당 주차의 주요 재무와 회계 개념 및 이슈를 학습한다.","inClass":"◦ 이론 강의의 정리 및 질의응답\n◦ 동영상 강의를 통해 학습한 내용에 대한 심화 이론 학습\n◦ 이론의 실제 적용 방법을 설명하고 예시를 제시\n◦ 학생들의 이해와 실습 결과에 대한 피드백 제공","post":"◦ 동영상 강의를 통해 반복 학습을 허용\n◦ 이론을 문제나 사례에 적용하는 과제 활동을 통해 문제 해결 역량을 강화","evalItems":[{"name":"출석","pct":10,"desc":"출석 및 수업 참여도"},{"name":"참여","pct":10,"desc":"과제 제출물의 성실성"},{"name":"중간고사","pct":40,"desc":"학기 전반부 강의 내용의 이해도 확인"},{"name":"기말고사","pct":40,"desc":"학기 후반부 강의 내용의 이해도 확인"}],"evalCriteria":"출석: 출석 및 수업 참여도 / 과제: 제출물의 성실성 / 중간·기말고사: 전반부·후반부 이해도","textbook":"","subTextbook":"","etc":""},"weeks":[{"topic":"회계 기초 Ⅰ","pre":"재무상태표, 손익계산서, 현금흐름표의 기본 구조","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":1,"type":"영상"},{"topic":"회계 기초 Ⅱ","pre":"수익인식과 비용인식","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":2,"type":"영상"},{"topic":"회계 기초 Ⅲ","pre":"자산화, 비용화, 무형자산과 손상","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":3,"type":"영상"},{"topic":"문화산업의 수익인식 Ⅰ","pre":"판매, 구독, 광고, 라이선스","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":4,"type":"영상"},{"topic":"문화산업의 수익인식 Ⅱ","pre":"로열티, 수익배분","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":5,"type":"영상"},{"topic":"콘텐츠 제작비와 무형자산","pre":"콘텐츠 제작비와 무형자산","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":6,"type":"영상"},{"topic":"중간고사","pre":"","intro":"","deep":"","wrap1":"","wrap2":"","minutes":75,"no":7,"type":"시험"},{"topic":"영화·드라마 산업의 회계","pre":"영화·드라마 산업의 회계","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":8,"type":"영상"},{"topic":"음악·엔터테인먼트 산업의 회계","pre":"음악·엔터테인먼트 산업의 회계","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":9,"type":"영상"},{"topic":"게임산업의 회계","pre":"게임산업의 회계","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":10,"type":"영상"},{"topic":"공연·전시·축제 산업의 회계","pre":"공연·전시·축제 산업의 회계","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":11,"type":"영상"},{"topic":"문화산업의 관리회계와 프로젝트 손익분석","pre":"관리회계와 프로젝트 손익분석","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":12,"type":"영상"},{"topic":"문화산업의 재무제표 분석","pre":"문화산업의 재무제표 분석","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":13,"type":"영상"},{"topic":"ESG 회계·공시","pre":"ESG 회계·공시","intro":"질의응답 (15분)","deep":"심화 이론 강의 (45분)","wrap1":"핵심내용 요약정리 및 다음 차시 안내 (10분)","wrap2":"이론 복습 권장 (5분)","minutes":75,"no":14,"type":"영상"},{"topic":"기말고사","pre":"","intro":"","deep":"","wrap1":"","wrap2":"","minutes":75,"no":15,"type":"시험"},{"topic":"","pre":"","intro":"","deep":"","wrap1":"","wrap2":"","minutes":"","no":16,"type":"없음"}]}},{"label":"샘플B_아동건강간호","courseRow":["2027-1","TEST0002","01","아동건강간호","CHILD HEALTH NURSING","간호학과","2","4","테스트교수B"],"data":{"consent":{"required":true,"optional":false,"at":""},"basic":{"semester":"2027-1","courseCode":"TEST0002","section":"01","nameKo":"아동건강간호","nameEn":"CHILD HEALTH NURSING","dept":"간호학과","grade":"4","majorType":"전공필수","credits":2,"prof":"테스트교수B","org":"간호대학 간호학과","position":"조교수","phone":"","classType":"Smart-F","creditPlan":"2학점(온1+오1)","devType":"신규","videoWeeks":4,"shootType":"셀프스튜디오","courseManual":false},"overview":{"purpose":"아동간호의 기본 개념과 주요 철학 및 아동 성장발달 특성에 대한 이해를 바탕으로 아동기 건강문제 해결을 위한 간호중재를 개발함.\n- 아동간호의 기본 개념과 주요 철학을 이해한다.\n- 아동의 성장발달 특성과 주요 건강 문제를 이해한다.\n- 아동기 건강 문제 해결을 위한 간호 중재를 개발한다.","features":"◦ 플립러닝을 활용한 학습 참여도 향상: 사전 강의 영상을 통해 학습자 주도 학습을 촉진하며, 수업 시간에는 심화 토론과 사례 분석에 집중. 영어 강의로 인한 학습자 부담을 경감.\n◦ 팀 프로젝트를 통한 실무 중심의 심화학습 제공: 이론 학습을 심화하여 임상 경험과 이론을 연결할 수 있도록 설계.","effects":"◦ 자기주도 학습 역량 강화\n◦ 이론과 프로젝트의 유기적 연결을 통한 학습 효과 극대화: 아동기 건강 문제를 종합적으로 이해하고 가족 중심 간호 중재 전략을 효과적으로 활용할 수 있는 역량 강화","summaryKo":"아동간호의 일반적 경향과 특성을 서술하고 어린이 성장발달 및 해부, 생리적 특성을 기술하며 신체적 사정과 기본욕구의 개념을 습득한다. 가족중심의 양육과 건강증진 요인을 강화하며 적합한 간호과정을 시범하여 아동건강문제 전문가로서의 능력을 기른다.","summaryEn":"A study of children and adolescents with common acute and chronic illness within the context of the family environment. Nursing strategies focus on intervention to promote, restore and maintain health and foster growth and development.","goals":"아동간호의 기본 개념과 주요 철학 및 아동 성장발달 특성에 대한 이해를 바탕으로 아동기 건강문제 해결을 위한 간호 중재를 개발한다."},"strategy":{"pre":"◦ 수업 전 개별 학습 단계로, 교수자가 제공한 동영상 강의를 통해 사전 학습 수행\n◦ 동영상 강의 내용을 통해 기본 개념과 주요 내용을 이해하며 In-class 활동 준비","inClass":"◦ 사전 학습 내용을 바탕으로 실시간 퀴즈 풀이 및 해설을 통해 학습 내용을 검토하고 요약 정리\n◦ 교수자가 사전 제시한 주제에 관한 토론 활동을 통해 비판적 사고 확장","post":"◦ 교수자가 제공한 Post-class 활동 내용을 중심으로 러닝 포트폴리오 작성 및 관리","evalItems":[{"name":"출석","pct":15,"desc":"온/오프라인 출결"},{"name":"과제","pct":15,"desc":"아동간호중재 관련 관심 주제 보고서"},{"name":"중간고사","pct":20,"desc":"이론 학습 시험"},{"name":"팀프로젝트","pct":35,"desc":"아동간호중재 개발 결과물"},{"name":"동료평가","pct":5,"desc":"프로젝트 팀원 평가"},{"name":"학습참여도","pct":10,"desc":"학습 참여도"}],"evalCriteria":"","textbook":"Jane W. Ball, et al. (2024). Child Health Nursing, 3rd Edition. Pearson","subTextbook":"교수 제작 PDF","etc":""},"weeks":[{"topic":"Course Orientation","pre":"","intro":"","deep":"(오프라인 강의) 교과목 오리엔테이션","wrap1":"","wrap2":"","minutes":100,"no":1,"type":"오프라인"},{"topic":"Overview of Pediatric Nursing","pre":"강의 동영상 시청","intro":"주요 학습 내용에 대한 실시간 퀴즈 (10분)","deep":"퀴즈 해설, 수업 주제 관련 토론 (20분)","wrap1":"핵심 내용 요약정리, 다음 차시 안내 (15분)","wrap2":"러닝 포트폴리오 관리 (5분)","minutes":50,"no":2,"type":"영상"},{"topic":"Determinants of Child Health (1)","pre":"강의 동영상 시청","intro":"주요 학습 내용에 대한 실시간 퀴즈 (10분)","deep":"퀴즈 해설, 수업 주제 관련 토론 (20분)","wrap1":"핵심 내용 요약정리, 다음 차시 안내 (15분)","wrap2":"러닝 포트폴리오 관리 (5분)","minutes":50,"no":3,"type":"영상"},{"topic":"Determinants of Child Health (2)","pre":"강의 동영상 시청","intro":"주요 학습 내용에 대한 실시간 퀴즈 (10분)","deep":"퀴즈 해설, 수업 주제 관련 토론 (20분)","wrap1":"핵심 내용 요약정리, 다음 차시 안내 (15분)","wrap2":"러닝 포트폴리오 관리 (5분)","minutes":50,"no":4,"type":"영상"},{"topic":"Health Issues in Childhood","pre":"강의 동영상 시청","intro":"주요 학습 내용에 대한 실시간 퀴즈 (10분)","deep":"퀴즈 해설, 수업 주제 관련 토론 (20분)","wrap1":"핵심 내용 요약정리, 다음 차시 안내 (15분)","wrap2":"러닝 포트폴리오 관리 (5분)","minutes":50,"no":5,"type":"영상"},{"topic":"Individual Project","pre":"","intro":"","deep":"(오프라인 강의) Exploring Topics of Interest and Interventions","wrap1":"","wrap2":"","minutes":100,"no":6,"type":"오프라인"},{"topic":"Midterm Exam","pre":"","intro":"","deep":"(오프라인 강의) 중간고사","wrap1":"","wrap2":"","minutes":60,"no":7,"type":"시험"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":8,"type":"오프라인"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":9,"type":"오프라인"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":10,"type":"오프라인"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":11,"type":"오프라인"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":12,"type":"오프라인"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":13,"type":"오프라인"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":14,"type":"오프라인"},{"topic":"Team Project","pre":"","intro":"","deep":"(오프라인 강의, IC-PBL) Development of Child Health Interventions","wrap1":"","wrap2":"","minutes":100,"no":15,"type":"오프라인"},{"topic":"","pre":"","intro":"","deep":"","wrap1":"","wrap2":"","minutes":"","no":16,"type":"없음"}]}},{"label":"샘플C_지속가능경영시스템","courseRow":["2027-1","TEST0003","01","지속가능경영시스템","Sustainable Management System","경영공학","3","전체","테스트교수C"],"data":{"consent":{"required":true,"optional":true,"at":""},"basic":{"semester":"2027-1","courseCode":"TEST0003","section":"01","nameKo":"지속가능경영시스템","nameEn":"Sustainable Management System","dept":"경영공학","grade":"전체","majorType":"교양","credits":3,"prof":"테스트교수C","org":"기술혁신대학 산업융합학부","position":"조교수","phone":"010-0000-0003","classType":"Smart-F","creditPlan":"3학점(온1.5+오1.5)","devType":"신규","videoWeeks":8,"shootType":"연구실","courseManual":false},"overview":{"purpose":"(목적) 본 교과목은 수강자가 산업통상자원부와 한국생산성본부에서 개발한 ESG 평가모형인 K-ESG 가이드라인을 활용하여 국내 기업들을 대상으로 ESG 활동성과를 평가하는 프로젝트를 경험할 수 있도록 설계하였다.\n(필요성) 최근 기업의 경영성과 평가에 있어서 비재무적 지표인 환경·사회·지배구조(ESG)에 대한 중요성이 부각되고 있다. 글로벌 자산운용사들이 책임투자원칙(PRI)을 천명함에 따라 ESG 성과를 창출하기 위한 기업의 노력이 요구된다. 따라서 산업계 진출을 예정하고 있는 재학생들에게 ESG 평가시스템에 대한 이해를 제고할 필요가 있다.","features":"본 교과목은 IC-PBL 시그니처 수업으로 전공에 제약없이 학부생이면 누구나 수강할 수 있는 교과목임. 수강자는 자신의 전공과 기업의 ESG 경영체계 간의 연계를 통해 융합교육의 특징과 전공지식의 고도화 장점이 있음.","effects":"수강생은 플립러닝 방식의 동영상 강의를 통해 UN SDGs의 개념을 기업경영 전반에 적용하는 ESG 경영원리를 심도있게 습득하고, 실무에 적용할 수 있는 프로젝트를 수행함으로써 졸업 이후 산업계 진출 시 지속가능발전에 기여할 수 있는 역량을 함양할 수 있을 것으로 기대됨.","summaryKo":"본 교과목은 국내의 산업환경과 현실을 고려하여 개발한 ESG 평가모형을 활용하여 국내 기업들을 대상으로 ESG 활동성과를 평가하는 프로젝트를 경험할 수 있도록 설계하였다.","summaryEn":"This course is designed to provide hands-on experience evaluating the ESG performance of domestic companies using an ESG evaluation model developed by the Ministry of Trade, Industry and Energy and the Korea Productivity Center.","goals":"• ESG와 SDGs 간의 연계성을 이해할 수 있다.\n• K-ESG 가이드라인을 활용하여 주어진 과제를 해결할 수 있다."},"strategy":{"pre":"• 학습자는 동영상 강의 시청\n• 학습자는 동영상 강의에서 제시된 문제를 풀이","inClass":"• 동영상 강의에서 제시되었던 문제에 기반한 퀴즈 참여\n• 교수자는 퀴즈 평가 결과 공유 후 그룹별 토론을 통해 문제 해결 역량 강화\n• 다음 주차 학습내용 안내","post":"• 과제에 대한 개별 복습\n• 개별 질의 및 응답","evalItems":[{"name":"출석","pct":10,"desc":"강의영상 시청율"},{"name":"과제","pct":10,"desc":"퀴즈 참여율"},{"name":"중간고사","pct":40,"desc":"1~7주차 학업성취도 측정"},{"name":"기말과제","pct":40,"desc":"ESG 평가 프로젝트 팀별 발표 평가"}],"evalCriteria":"","textbook":"ESG, 얼마나 윤리적인 선택인가 (도서출판 청람)","subTextbook":"","etc":""},"weeks":[{"topic":"수업 오리엔테이션 / ESG 경영 개론","pre":"","intro":"","deep":"대면 수업","wrap1":"","wrap2":"","minutes":"","no":1,"type":"오프라인"},{"topic":"ESG의 개념과 역사적 배경","pre":"- UN환경계획\n- 글로벌 콤팩트\n- 책임투자원칙","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":2,"type":"영상"},{"topic":"의사결정과 행위의 윤리성","pre":"- 목적론\n- 의무론","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":3,"type":"영상"},{"topic":"기업의 본질과 목적","pre":"- 집합론\n- 존재론\n- 이해관계자","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":4,"type":"영상"},{"topic":"윤리경영 실행체계","pre":"- 3C체계\n- 윤리경영 유형","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":5,"type":"영상"},{"topic":"ESG 공시 및 글로벌 규제 현황","pre":"- ISSB S1, S2\n- ESRS\n- SEC 기후보고\n- KSSB","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":6,"type":"영상"},{"topic":"ESG 리스크 사례","pre":"- 엔론\n- 대우해양조선\n- 디젤 게이트\n- 지멘스","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":7,"type":"영상"},{"topic":"중간고사","pre":"1~7주차 학습내용 학업성취도 평가","intro":"","deep":"","wrap1":"","wrap2":"","minutes":"","no":8,"type":"시험"},{"topic":"ESG 평가체계 (1)","pre":"- 정보공시 영역\n- 환경 영역","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":9,"type":"영상"},{"topic":"ESG 평가체계 (2)","pre":"- 사회 영역\n- 거버넌스 영역","intro":"학습영상 시청 확인: LMS 퀴즈 테스트 (40분)","deep":"팀별 사례탐구 발표 및 토론 (40분)","wrap1":"사례탐구 및 토론 피드백, 다음 차시 안내 (15분)","wrap2":"개인별 전공 연관성 관점에서 학습내용 정리 (5분)","minutes":100,"no":10,"type":"영상"},{"topic":"팀 프로젝트: 평가 대상 기업 선정","pre":"","intro":"","deep":"대면 수업","wrap1":"","wrap2":"","minutes":"","no":11,"type":"오프라인"},{"topic":"팀 프로젝트 중간발표: 평가 대상 기업 개요","pre":"","intro":"","deep":"대면 수업","wrap1":"","wrap2":"","minutes":"","no":12,"type":"오프라인"},{"topic":"팀 프로젝트: K-ESG 가이드라인 활용 기업 평가","pre":"","intro":"","deep":"대면 수업","wrap1":"","wrap2":"","minutes":"","no":13,"type":"오프라인"},{"topic":"팀 프로젝트 중간발표: 평가결과 보고","pre":"","intro":"","deep":"대면 수업","wrap1":"","wrap2":"","minutes":"","no":14,"type":"오프라인"},{"topic":"최종 발표회","pre":"","intro":"","deep":"대면 수업","wrap1":"","wrap2":"","minutes":"","no":15,"type":"오프라인"},{"topic":"기말과제 평가","pre":"15주차 최종발표 내용 피드백 기반 최종 보고서 제출","intro":"","deep":"","wrap1":"","wrap2":"","minutes":"","no":16,"type":"시험"}]}},{"label":"샘플D_고급표현학습(대학원)","courseRow":["2027-1","TEST0004","01","고급표현학습","Advanced Representation Learning","인공지능학과","3","대학원","테스트교수D"],"data":{"consent":{"required":true,"optional":true,"at":""},"basic":{"semester":"2027-1","courseCode":"TEST0004","section":"01","nameKo":"고급표현학습","nameEn":"Advanced Representation Learning","dept":"인공지능학과","grade":"대학원","majorType":"전공선택","credits":3,"prof":"테스트교수D","org":"소프트웨어대학 컴퓨터소프트웨어학부","position":"부교수","phone":"010-0000-0004","classType":"Smart-F","creditPlan":"3학점(온1.5+오1.5)","devType":"신규","videoWeeks":13,"shootType":"셀프스튜디오","courseManual":false},"overview":{"purpose":"○ 제한된 라벨 환경에서 효과적으로 학습할 수 있는 최신 표현 학습 기법의 이론과 원리를 학습함\n○ 자가 학습, 반지도 학습, 약한지도 학습의 핵심 개념과 학습 패러다임을 이해함\n○ 대조 학습, 마스크 모델링, 예측 학습 등 최신 인공지능 기술의 기반이 되는 표현 학습 기법을 습득함\n○ MAE, VideoMAE, V-JEPA 등 최신 연구 사례를 분석하여 실제 연구 동향을 이해함\n○ 최신 연구 논문을 비판적으로 분석하고 발표하는 과정을 통해 독립적인 연구 수행 역량을 강화함\n○ 기초 모델 시대의 핵심 기술인 표현 학습에 대한 심층적인 이해를 바탕으로 향후 연구 및 응용 능력을 함양함","features":"○ 데이터 라벨 의존성을 줄이는 최신 인공지능 학습 방법론을 체계적으로 학습할 수 있음\n○ 컴퓨터 비전 분야뿐만 아니라 멀티모달 AI 및 기초모델 분야로 확장 가능한 핵심 표현 학습 기술을 습득할 수 있음\n○ 대조 학습, 마스크 모델링, 예측 학습 등 최신 연구 분야를 집중적으로 다룸\n○ 최신 대표 모델(MAE, VideoMAE, V-JEPA)을 사례 중심으로 분석하여 실제 연구 적용 능력을 배양함\n○ 학생 주도형 세미나를 통해 논문 분석 능력 및 학술 발표 역량을 강화함\n○ 최신 국제 학회(CVPR, ICCV, ECCV, NeurIPS, ICLR 등)의 연구 동향을 직접 학습할 수 있음\n○ 이론 학습과 연구 논문 분석을 병행하여 연구 수행 능력과 비판적 사고 능력을 동시에 향상시킬 수 있음","effects":"○ Representation Learning의 이론적 기반과 최신 연구 동향에 대한 이해도 향상\n○ 제한된 데이터 환경에서의 효율적인 학습 방법론 설계 능력 배양\n○ 최신 인공지능 연구 논문을 독립적으로 분석하고 비판적으로 평가하는 역량 강화\n○ 연구 결과를 논리적으로 정리하고 발표하는 학술 커뮤니케이션 능력 향상\n○ Foundation Model 기반 차세대 인공지능 연구를 수행할 수 있는 기초 연구 역량 확보\n○ 자기주도 학습 및 협업 능력 향상\n○ 향후 석·박사 연구 및 국제 학술대회 논문 연구 수행 역량 강화","summaryKo":"본 교과목은 제한된 라벨 환경에서의 학습 문제를 해결하기 위한 다양한 Representation Learning 기법을 심도 있게 다룬다. Self-Supervised Learning, Weakly Supervised Learning, Semi-Supervised Learning을 중심으로 데이터 효율적인 학습 방법론과 그 이론적 기반을 학습한다. 특히 Contrastive Learning, Masked Modeling, Predictive Learning 등 최근 인공지능 분야에서 핵심적으로 활용되는 표현 학습 기법을 탐구하고, MAE, VideoMAE, V-JEPA와 같은 최신 모델을 사례로 분석한다. 강의 후반부는 수강생 주도의 세미나 형태로 진행되며, 최신 연구 논문을 비판적으로 분석하고 발표함으로써 연구 수행 능력과 학문적 통찰력을 함양하는 것을 목표로 한다.","summaryEn":"This course focuses on advanced representation learning techniques for learning from limited or unlabeled data. It covers self-supervised, weakly supervised, and semi-supervised learning paradigms, with an emphasis on data-efficient learning and theoretical foundations. Students will explore modern approaches such as contrastive learning, masked modeling, and predictive learning, along with recent models including MAE, VideoMAE, and V-JEPA. The latter part of the course consists of student-led seminars, where participants critically review and present recent research papers, aiming to develop research skills and analytical thinking.","goals":"○ Representation Learning의 기본 개념과 이론적 배경을 이해한다.\n○ Self-Supervised, Semi-Supervised, Weakly Supervised Learning 기법의 차이점과 특징을 설명할 수 있다.\n○ Contrastive Learning, Masked Modeling, Predictive Learning 알고리즘을 이해하고 활용할 수 있다.\n○ MAE, VideoMAE, V-JEPA 등 최신 모델의 구조와 학습 원리를 분석할 수 있다.\n○ 최신 연구 논문을 비판적으로 분석하고 연구 아이디어를 도출할 수 있다."},"strategy":{"pre":"○ 강의 자료 및 논문을 사전 학습\n○ 핵심 개념 및 수학적 배경 이론 복습\n○ 주요 논문의 초록(Abstract) 및 핵심 아이디어 사전 검토","inClass":"○ 핵심 이론 강의\n○ 최신 연구 사례 분석\n○ 논문 리뷰 및 토론\n○ 문제 해결 및 질의응답\n○ 학생 발표 및 피드백","post":"○ 강의 내용 복습\n○ 논문 정리 및 요약\n○ 발표 자료 보완\n○ 추가 읽기 자료 학습\n○ 연구 아이디어 도출 및 토론","evalItems":[{"name":"출석","pct":10,"desc":"수업 참여도 및 출석 성실성"},{"name":"중간고사","pct":30,"desc":"Representation Learning 핵심 이론 이해도 및 응용 능력 평가"},{"name":"기말고사","pct":30,"desc":"최신 표현 학습 기법에 대한 종합적인 이해도 평가"},{"name":"학습참여도","pct":30,"desc":"논문 발표, 세미나 참여도, 토론 참여도 및 발표 완성도 평가"}],"evalCriteria":"","textbook":"강의자료 중심","subTextbook":"강의자료 중심","etc":""},"weeks":[{"topic":"Representation Learning 기초: Feature Learning, Information Theory 관점","pre":"기초학습","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":1,"type":"영상"},{"topic":"Self-Supervised Learning 개요 및 Pretext Task","pre":"Jigsaw, Rotation, Colorization, Inpainting","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":2,"type":"영상"},{"topic":"Contrastive Learning I","pre":"SimCLR, MoCo","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":3,"type":"영상"},{"topic":"Contrastive Learning II","pre":"BYOL, Non-contrastive methods","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":4,"type":"영상"},{"topic":"Semi-Supervised Learning: Pseudo-labeling, Consistency Regularization","pre":"Pseudo-labeling, Consistency Regularization","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":5,"type":"영상"},{"topic":"Weakly Supervised Learning","pre":"CAM 기반 방법","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":6,"type":"영상"},{"topic":"Masked Modeling I","pre":"Masked Modeling I","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":7,"type":"영상"},{"topic":"중간고사","pre":"중간고사","intro":"","deep":"","wrap1":"","wrap2":"","minutes":200,"no":8,"type":"시험"},{"topic":"Masked Modeling II","pre":"MAE, VideoMAE","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":9,"type":"영상"},{"topic":"Predictive Learning","pre":"JEPA, V-JEPA","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":10,"type":"영상"},{"topic":"최신 논문 세미나 1","pre":"세미나 준비","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":11,"type":"영상"},{"topic":"최신 논문 세미나 2","pre":"세미나 준비","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":12,"type":"영상"},{"topic":"최신 논문 세미나 3","pre":"세미나 준비","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":13,"type":"영상"},{"topic":"최신 논문 세미나 4","pre":"세미나 준비","intro":"온라인 수업 내용 간단히 리뷰 (30분)","deep":"주요 내용 정리 (130분)","wrap1":"논의 (20분)","wrap2":"다음주 내용 공유 (20분)","minutes":200,"no":14,"type":"영상"},{"topic":"기말고사","pre":"기말고사","intro":"","deep":"","wrap1":"","wrap2":"","minutes":200,"no":15,"type":"시험"},{"topic":"","pre":"","intro":"","deep":"","wrap1":"","wrap2":"","minutes":"","no":16,"type":"없음"}]}}];
const HT_ACCOUNT = 'hyflip@hanyang.ac.kr';
const HT_TEST_FOLDER = 'HYFLIP_신청서PDF_테스트';
const HT_REAL_FOLDER = 'HYFLIP_신청서PDF';
const HT_RESULT_TAB = '자동점검';
const HT_PROP = 'HT_SELFTEST';
const HT_RECEIPT_BODY = [
  '{교수명} 교수님, 안녕하십니까.',
  '{학기}학기 플립러닝 콘텐츠 개발 신청이 접수되었습니다.',
  '',
  '- 접수번호: {접수번호}',
  '- 과목: {과목명} ({수업유형})',
  '- 신청서 PDF: {PDF링크}',
  '',
  '서명한 신청서 1부를 소속 단과대학 RC 행정팀을 경유해 그룹웨어 공문으로 제출해 주십시오({마감일시}까지).',
  '개인정보서약서는 온라인 동의로 대신하므로 따로 내지 않으셔도 됩니다. 동의 내역(동의 일시 포함)은 신청서 PDF 마지막 쪽에 들어 있습니다.',
  '마감 전까지 신청 화면에서 내용을 수정할 수 있습니다.',
  '',
  '문의: {담당자연락처}',
  'HY FLIP 에듀테크혁신팀'
].join('\n');

/** 실제 2027-1 설정값 (docs/설정값_2027-1.md) */
function ht_realConfig_() {
  return [
    ['모집학기', '2027-1', true],
    ['신청시작', new Date('2026-12-05T09:00:00+09:00')],
    ['신청마감', new Date('2026-12-16T17:00:00+09:00')],   // 12/14 → 12/16 연장(12/14 결정)
    ['개발기간시작', new Date('2026-12-15T00:00:00+09:00')],
    ['개발기간종료', new Date('2027-02-19T00:00:00+09:00')],
    ['담당자연락처', '에듀테크혁신팀 02-2220-1406'],
    ['발신계정', HT_ACCOUNT],
    ['Smart-F 최소주차', 8],
    ['Smart-B 최소주차', 4],
    ['학기종료일', new Date('2027-06-21T00:00:00+09:00')]
  ];
}

/* ───────────────────────── 공통 ───────────────────────── */

function ht_isTestSheet_() { return /테스트|test/i.test(SpreadsheetApp.getActive().getName()); }
function ht_requireTest_() {
  if (!ht_isTestSheet_()) throw new Error('테스트 사본에서만 실행할 수 있습니다. 시트 이름에 "테스트"가 들어 있어야 합니다(지금: ' + SpreadsheetApp.getActive().getName() + ').');
}
function ht_requireReal_() {
  if (ht_isTestSheet_()) throw new Error('실제 시트에서만 실행할 수 있습니다. 지금 시트 이름에 "테스트"가 들어 있습니다(' + SpreadsheetApp.getActive().getName() + ').');
}
function ht_log_(lines, msg) { lines.push(msg); Logger.log(msg); }

/** 설정 탭: 항목이 있으면 값을 바꾸고, 없으면 맨 아래에 추가 */
/** 사람이 이미 적어 둔 값을 존중할 항목: 비어 있을 때만 채움 */
const HT_KEEP_IF_SET = ['담당자연락처'];
function ht_setConfig_(key, value, asText) {
  const sh = sh_(SHEET.CONFIG);
  const last = sh.getLastRow();
  let row = 0;
  if (last >= 2) {
    const keys = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) if (String(keys[i][0]).trim() === key) { row = i + 2; break; }
  }
  if (!row) { row = last + 1; sh.getRange(row, 1).setValue(key); }
  const cell = sh.getRange(row, 2);
  if (HT_KEEP_IF_SET.indexOf(key) > -1 && String(cell.getValue() || '').trim()) return;
  if (asText) { cell.setNumberFormat('@'); cell.setValue(String(value)); }
  else cell.setValue(value);
}
function ht_getConfig_(key) {
  const cfg = getConfig_();
  return cfg[key] === undefined ? '' : cfg[key];
}

/** 이름으로 드라이브 폴더 찾기(없으면 만들기) */
function ht_folder_(name) {
  const it = DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFolder(name);
}
function ht_folderOk_(id) {
  if (!id) return null;
  try { return DriveApp.getFolderById(String(id)); } catch (e) { return null; }
}

/** 메일문구 접수안내: 비어 있거나 개인정보서약서 별도 제출 문구가 남아 있으면 새 문구로 바꿈(이전 문구는 로그에 남김) */
function ht_fixReceiptMail_(lines) {
  const m = sh_(SHEET.MAIL);
  const hm = headers_(m);
  const col = hm['본문'] || 4;
  const last = m.getLastRow();
  const kinds = last < 2 ? [] : m.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < kinds.length; i++) {
    if (String(kinds[i][0]).trim() !== '접수안내') continue;
    const cell = m.getRange(i + 2, col);
    const old = String(cell.getValue() || '');
    if (old && (old.indexOf('서약서') === -1 || old.indexOf('따로 내지') !== -1)) {
      ht_log_(lines, '· 메일문구 접수안내: 서약서 별도 제출 문구가 없어 그대로 둠');
      return;
    }
    cell.setValue(HT_RECEIPT_BODY);
    ht_log_(lines, '· 메일문구 접수안내 본문을 "서약서 불필요·동의 내역은 PDF 마지막 쪽" 문구로 바꿈' + (old ? ' (이전 문구: ' + old.slice(0, 60).replace(/\n/g, ' ') + '…)' : ''));
    return;
  }
  ht_log_(lines, '⚠️ 메일문구 탭에 "접수안내" 행이 없습니다. setup이 오류로 알려 줍니다.');
}

/* ───────────────────────── 1) 테스트 사본 준비 ───────────────────────── */

function prepareTestCopy() {
  ht_requireTest_();
  const lines = [];
  ht_log_(lines, '[prepareTestCopy] ' + SpreadsheetApp.getActive().getName());
  const user = String(Session.getActiveUser().getEmail() || '');
  if (user && user.toLowerCase() !== HT_ACCOUNT) ht_log_(lines, '⚠️ 지금 계정은 ' + user + ' 입니다. 부서 공동계정 ' + HT_ACCOUNT + '로 실행하는 것을 권장합니다.');

  // PDF 폴더: 사본에는 실제 폴더 ID가 복사되어 있을 수 있으므로 항상 테스트 폴더로 바꿈
  const folder = ht_folder_(HT_TEST_FOLDER);
  ht_setConfig_('PDF폴더ID', folder.getId());
  ht_log_(lines, '· PDF폴더ID → ' + HT_TEST_FOLDER + ' (' + folder.getId() + ')');

  // 설정값: 실제 값과 같되 신청기간만 "지금 ~ 12/31"로
  ht_realConfig_().forEach(function (r) { ht_setConfig_(r[0], r[1], r[2]); });
  ht_setConfig_('신청시작', new Date(Date.now() - 60 * 1000));
  ht_setConfig_('신청마감', new Date('2026-12-31T17:00:00+09:00'));
  if (!ht_getConfig_('허용도메인')) ht_setConfig_('허용도메인', 'hanyang.ac.kr');
  ht_log_(lines, '· 설정: 신청기간 지금~2026-12-31 17:00, 발신계정 ' + HT_ACCOUNT + ', 학기종료일 2027-06-21, Smart-F 8·Smart-B 4');

  // 개설과목: 테스트 과목 4줄 (이미 있으면 건너뜀)
  const c = sh_(SHEET.COURSE);
  const ch = headers_(c);
  const have = {};
  if (c.getLastRow() >= 2) c.getRange(2, ch['학수번호'], c.getLastRow() - 1, 1).getValues().forEach(function (r) { have[String(r[0])] = true; });
  let added = 0;
  HT_SAMPLES.forEach(function (s) {
    if (have[s.courseRow[1]]) return;
    const row = c.getLastRow() + 1;
    c.getRange(row, 1).setNumberFormat('@');
    c.getRange(row, 1, 1, s.courseRow.length).setValues([s.courseRow]);
    added++;
  });
  ht_log_(lines, '· 개설과목: 테스트 과목 ' + added + '줄 추가' + (added < HT_SAMPLES.length ? ' (' + (HT_SAMPLES.length - added) + '줄은 이미 있음)' : ''));

  ht_fixReceiptMail_(lines);
  SpreadsheetApp.flush();
  setup();
  ht_log_(lines, '· setup 완료 (트리거 확인)');
  ht_log_(lines, '✅ 테스트 사본 준비 끝. 다음: runSelfTest 실행');
  return lines.join('\n');
}

/* ───────────────────────── 2) 자동 점검 ───────────────────────── */

function runSelfTest() {
  ht_requireTest_();
  const folderId = String(ht_getConfig_('PDF폴더ID') || '');
  const folder = ht_folderOk_(folderId);
  if (!folder || String(folder.getName()) !== HT_TEST_FOLDER) throw new Error('먼저 prepareTestCopy를 실행하세요. (PDF폴더ID가 테스트 폴더 ' + HT_TEST_FOLDER + '가 아닙니다)');
  const prev = PropertiesService.getScriptProperties().getProperty(HT_PROP);
  if (prev) throw new Error('이전 자동 점검 자료가 남아 있습니다. cleanupSelfTest를 먼저 실행하세요.');

  const out = [];   // [구분, 항목, 결과, 내용]
  const OK = '✅ 통과', NG = '❌ 실패', EYE = '👀 눈으로 확인';
  const rec = function (group, name, pass, note) { out.push([group, name, pass === true ? OK : pass === false ? NG : EYE, note || '']); };
  const step = function (group, name, fn) {
    try { fn(); } catch (e) { rec(group, name, false, '오류: ' + (e && e.message ? e.message : e)); }
  };
  const store = { ids: [], tmp: [], files: [] };
  const save = function () { PropertiesService.getScriptProperties().setProperty(HT_PROP, JSON.stringify(store)); };
  const copy = function (o) { return JSON.parse(JSON.stringify(o)); };
  const fileOf = function (url) { const id = fileIdFromUrl_(url); return id ? DriveApp.getFileById(id) : null; };
  const list = sh_(SHEET.LIST);
  const hm = headers_(list);
  const cellOf = function (id, col) { return list.getRange(findListRow_(id), hm[col]); };
  const editStatus = function (id, value) {
    const r = cellOf(id, '선정상태');
    r.setValue(value);
    onStatusEdit({ range: r, value: value });
    SpreadsheetApp.flush();
  };
  const user = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const quota0 = MailApp.getRemainingDailyQuota();
  const ids = {};

  rec('환경', '실행 계정', user === HT_ACCOUNT ? true : null, user || '(확인 불가)');
  rec('환경', '모집학기·신청기간', isOpen_(getConfig_()) && String(ht_getConfig_('모집학기')) === '2027-1', '모집학기 ' + ht_getConfig_('모집학기') + ', 신청 가능=' + isOpen_(getConfig_()));

  // 샘플 A·C·D 제출 → 접수번호, 실제 PDF
  [0, 2, 3].forEach(function (k) {
    const s = HT_SAMPLES[k];
    step(s.label, '제출 → 접수번호·PDF', function () {
      const r = submitApp({ id: '', data: copy(s.data) });
      if (!r.ok) { rec(s.label, '제출 → 접수번호', false, (r.errors || []).join(' / ')); return; }
      ids[k] = r.id; store.ids.push(r.id); save();
      rec(s.label, '제출 → 접수번호', /^FL-2027-1-\d{3}$/.test(r.id), r.id);
      const f = fileOf(r.pdf);
      store.files.push(f.getId()); save();
      const parent = f.getParents().hasNext() ? f.getParents().next().getId() : '';
      rec(s.label, 'PDF 파일 생성(종류·크기·폴더)', f.getMimeType() === 'application/pdf' && f.getSize() > 0 && parent === folder.getId(),
        f.getMimeType() + ', ' + Math.round(f.getSize() / 1024) + 'KB, ' + (parent === folder.getId() ? '테스트 폴더' : '다른 폴더'));
      rec(s.label, 'PDF 열어 한글·표 모양 확인', null, r.pdf);
    });
  });
  const quota1 = MailApp.getRemainingDailyQuota();
  rec('메일', '접수 안내 메일 3통 발송', quota0 - quota1 >= 3 ? true : null,
    '메일 한도 ' + quota0 + ' → ' + quota1 + (quota0 - quota1 >= 3 ? '' : ' (한도 표시가 늦게 바뀔 수 있음: hyflip 메일함에서 3통 확인)'));

  // 샘플 B: Smart-F 영상 4주 → 차단 / 임시저장은 됨
  step(HT_SAMPLES[1].label, 'Smart-F 영상 4주 → 차단', function () {
    const r = submitApp({ id: '', data: copy(HT_SAMPLES[1].data) });
    rec(HT_SAMPLES[1].label, 'Smart-F 영상 4주 → 제출 차단', r.ok === false && (r.errors || []).join(' ').indexOf('8주') > -1, (r.errors || [r.id]).join(' / '));
    if (r.ok) { store.ids.push(r.id); save(); }
  });
  step(HT_SAMPLES[1].label, '임시저장 → 다시 열기', function () {
    const d = saveDraft({ id: '', step: 4, data: copy(HT_SAMPLES[1].data) });
    store.tmp.push(d.id); save();
    const back = loadApp(d.id);
    rec(HT_SAMPLES[1].label, '임시저장 → 다시 열기(16주 그대로)', /^TMP-/.test(d.id) && back.data && back.data.weeks && back.data.weeks.length === 16, d.id);
  });

  // A: 마감 전 수정 재제출 → 같은 번호, 새 PDF, 이전 PDF 휴지통
  step(HT_SAMPLES[0].label, '수정 재제출', function () {
    const id = ids[0];
    if (!id) throw new Error('샘플 A 접수 실패로 건너뜀');
    const oldUrl = String(cellOf(id, 'PDF링크').getValue());
    const q = MailApp.getRemainingDailyQuota();
    const d = loadApp(id).data;
    d.strategy.textbook = '문화산업 회계 강의노트(교수 제작) — 자동 점검 수정';
    const r = submitApp({ id: id, data: d });
    const nf = fileOf(r.pdf); store.files.push(nf.getId()); save();
    const of = fileOf(oldUrl);
    rec(HT_SAMPLES[0].label, '수정 재제출: 번호 유지·새 PDF·이전 PDF 휴지통·메일 없음',
      r.ok && r.id === id && !r.isNew && r.pdf !== oldUrl && of.isTrashed() && MailApp.getRemainingDailyQuota() === q,
      r.id + ' / 이전 PDF 휴지통=' + of.isTrashed());
  });

  // 심의: 선정 / 미선정(사유 필수) / 보완요청 — 실제 onStatusEdit
  step('심의', '선정 메일', function () {
    const id = ids[0]; if (!id) throw new Error('샘플 A 없음');
    editStatus(id, '선정');
    rec('심의', 'A 선정 → 선정 메일(메일발송=Y)', String(cellOf(id, '메일발송').getValue()) === 'Y', id);
    rec('심의', 'A 선정 후 교수 수정 불가', loadApp(id).editable === false, '');
  });
  step('심의', '미선정 메일', function () {
    const id = ids[3]; if (!id) throw new Error('샘플 D 없음');
    editStatus(id, '미선정');
    const note = String(cellOf(id, '선정상태').getNote() || '');
    rec('심의', 'D 미선정(사유 없음) → 메일 안 보냄 + 메모', String(cellOf(id, '메일발송').getValue()) === 'N' && note.indexOf('미선정사유') > -1, note);
    cellOf(id, '미선정사유').setValue('자동 점검: 예산 범위 초과로 다음 학기 재신청 권장');
    editStatus(id, '미선정');
    rec('심의', 'D 사유 입력 후 → 미선정 메일(메일발송=Y)', String(cellOf(id, '메일발송').getValue()) === 'Y', id);
  });
  step('심의', '보완요청 메일', function () {
    const id = ids[2]; if (!id) throw new Error('샘플 C 없음');
    cellOf(id, '보완내용').setValue('자동 점검: 9~10주차 Pre-class 퀴즈 문항 수를 적어 주세요');
    cellOf(id, '보완기한').setValue(new Date(Date.now() + 7 * 86400000));
    editStatus(id, '보완요청');
    rec('심의', 'C 보완요청 → 메일(메일발송=Y)·교수 수정 가능', String(cellOf(id, '메일발송').getValue()) === 'Y' && loadApp(id).editable === true, id);
  });
  const quota2 = MailApp.getRemainingDailyQuota();
  rec('메일', '심의 메일 3통 발송(선정·미선정·보완요청)', quota1 - quota2 >= 3 ? true : null,
    '메일 한도 ' + quota1 + ' → ' + quota2 + ' · 모든 메일은 ' + (user || HT_ACCOUNT) + ' 메일함으로 감');

  // 시트 수식: 개인정보삭제일 = 학기종료일 + 2년, 이력삭제일
  step('시트', '보관기간 수식', function () {
    const id = ids[0] || ids[2] || ids[3]; if (!id) throw new Error('접수된 샘플 없음');
    SpreadsheetApp.flush();
    const end = cellOf(id, '학기종료일').getValue();
    const piCell = cellOf(id, '개인정보삭제일'), piv = piCell.getValue();
    const ymd = function (d) { return d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : String(d || '(비어 있음)'); };
    rec('시트', '학기종료일 기록 = 2027-06-21', ymd(end) === '2027-06-21', ymd(end));
    const sem = cellOf(id, '학기').getValue();
    rec('시트', '신청목록 학기 칸 = 텍스트 2027-1(날짜로 안 바뀜)', typeof sem === 'string' && sem === '2027-1', String(sem));
    const want = end instanceof Date ? new Date(end.getFullYear() + 2, end.getMonth(), end.getDate()) : null;
    const piOk = piv instanceof Date && want && Math.abs(piv.getTime() - want.getTime()) <= 2 * 86400000;
    rec('시트', '개인정보삭제일 = 학기종료일 + 2년 (수식)', piOk, ymd(piv) + (piCell.getFormula() ? ' · 수식 있음' : ' · 수식 없음 → 2년 뒤 자동 삭제가 안 됨'));
    const hv = cellOf(id, '이력삭제일').getValue();
    rec('시트', '이력삭제일 계산됨 (수식)', hv instanceof Date, ymd(hv));
  });
  step('시트', '현황 탭', function () {
    const s = SpreadsheetApp.getActive().getSheetByName('현황');
    if (!s) { rec('시트', '현황 탭', null, '현황 탭 없음'); return; }
    const v = s.getRange(1, 1, Math.min(s.getLastRow(), 8), Math.min(s.getLastColumn(), 6)).getValues()
      .map(function (r) { return r.filter(function (x) { return x !== ''; }).join(' | '); }).filter(String).join(' / ');
    rec('시트', '현황 탭 건수(접수 3 반영 확인)', null, v.slice(0, 300));
  });

  rec('사람 확인', '웹 앱 화면: PC·휴대폰으로 열기, 개인 Gmail 접근 거부', null, 'docs/자동점검_실행.md 4단계 체크리스트');
  ht_writeResults_(out);
  const fail = out.filter(function (r) { return r[2] === NG; }).length;
  const eye = out.filter(function (r) { return r[2] === EYE; }).length;
  const msg = '자동 점검 끝: 통과 ' + (out.length - fail - eye) + ' · 실패 ' + fail + ' · 눈으로 확인 ' + eye + ' → "' + HT_RESULT_TAB + '" 탭을 확인하세요. 끝나면 cleanupSelfTest 실행';
  Logger.log(msg);
  return msg;
}

function ht_writeResults_(out) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(HT_RESULT_TAB) || ss.insertSheet(HT_RESULT_TAB);
  sh.clear();
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  const fail = out.filter(function (r) { return r[2].indexOf('❌') === 0; }).length;
  const eye = out.filter(function (r) { return r[2].indexOf('👀') === 0; }).length;
  const rows = [['HY FLIP 자동 점검 ' + now, '통과 ' + (out.length - fail - eye), '실패 ' + fail, '눈으로 확인 ' + eye],
    ['구분', '확인 항목', '결과', '내용']].concat(out);
  sh.getRange(1, 1, rows.length, 4).setValues(rows);
}

/* ───────────────────────── 3) 정리 ───────────────────────── */

function cleanupSelfTest() {
  ht_requireTest_();
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(HT_PROP);
  if (!raw) { Logger.log('정리할 자동 점검 자료가 없습니다.'); return '정리할 자료 없음'; }
  const store = JSON.parse(raw);
  const list = sh_(SHEET.LIST), hm = headers_(list), detail = sh_(SHEET.DETAIL);
  let rows = 0, files = 0;
  store.ids.forEach(function (id) {
    let row;
    try { row = findListRow_(id); } catch (e) { return; }
    const pdf = String(list.getRange(row, hm['PDF링크']).getValue() || '');
    const fid = fileIdFromUrl_(pdf);
    if (fid && store.files.indexOf(fid) === -1) store.files.push(fid);
    // 수식이 있는 칸은 그대로 두고 값만 지움 (신청목록에 미리 깔린 수식 보존)
    const width = list.getLastColumn();
    const formulas = list.getRange(row, 1, 1, width).getFormulas()[0];
    for (let c = 0; c < width; c++) {
      if (!formulas[c]) { const cell = list.getRange(row, c + 1); cell.clearContent(); cell.clearNote(); }
    }
    deleteDetailById_(detail, id);
    rows++;
  });
  store.tmp.forEach(function (id) { deleteDetailById_(detail, id); });
  store.files.forEach(function (fid) { try { DriveApp.getFileById(fid).setTrashed(true); files++; } catch (e) { /* 이미 삭제 */ } });
  props.deleteProperty(HT_PROP);
  SpreadsheetApp.flush();
  const msg = '정리 끝: 신청 ' + rows + '건·임시저장 ' + store.tmp.length + '건·PDF ' + files + '개 (PDF는 휴지통). 자동점검 탭은 남겨 둠';
  const sh = SpreadsheetApp.getActive().getSheetByName(HT_RESULT_TAB);
  if (sh) sh.getRange(sh.getLastRow() + 2, 1, 1, 2).setValues([[Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), msg]]);
  Logger.log(msg);
  return msg;
}

/* ───────────────────────── 4) 실제 시트 준비 ───────────────────────── */

function prepareRealSheet() {
  ht_requireReal_();
  const lines = [];
  ht_log_(lines, '[prepareRealSheet] ' + SpreadsheetApp.getActive().getName());
  const user = String(Session.getActiveUser().getEmail() || '');
  if (user && user.toLowerCase() !== HT_ACCOUNT) ht_log_(lines, '⚠️ 지금 계정은 ' + user + ' 입니다. 실제 시트는 반드시 ' + HT_ACCOUNT + '로 설치·배포하세요.');

  const cur = ht_folderOk_(ht_getConfig_('PDF폴더ID'));
  if (cur && String(cur.getName()) !== HT_TEST_FOLDER) {
    ht_log_(lines, '· PDF폴더ID: 기존 폴더 유지 (' + cur.getName() + ')');
  } else {
    const f = ht_folder_(HT_REAL_FOLDER);
    ht_setConfig_('PDF폴더ID', f.getId());
    ht_log_(lines, '· PDF폴더ID → ' + HT_REAL_FOLDER + ' (' + f.getId() + ')');
  }
  ht_realConfig_().forEach(function (r) { ht_setConfig_(r[0], r[1], r[2]); });
  if (!ht_getConfig_('허용도메인')) ht_setConfig_('허용도메인', 'hanyang.ac.kr');
  ht_log_(lines, '· 설정: 2027-1, 신청 2026-12-05 09:00 ~ 12-16 17:00, 개발 12-15 ~ 02-19, 발신계정 ' + HT_ACCOUNT + ', 학기종료일 2027-06-21');

  const c = sh_(SHEET.COURSE), ch = headers_(c);
  let n = 0, tests = 0;
  if (c.getLastRow() >= 2) c.getRange(2, 1, c.getLastRow() - 1, c.getLastColumn()).getValues().forEach(function (r) {
    if (semKey_(r[ch['학기'] - 1]) === '2027-1') n++;
    if (/^TEST\d{4}$/.test(String(r[ch['학수번호'] - 1]))) tests++;
  });
  ht_log_(lines, n ? '· 개설과목: 2027-1 과목 ' + n + '개' : '⚠️ 개설과목에 2027-1 과목이 없습니다. 12/5 전에 학사시스템 개설과목을 붙여넣으세요(과목 검색용).');
  if (tests) ht_log_(lines, '⚠️ 개설과목에 테스트 과목(TEST000x) ' + tests + '줄이 있습니다. 지워 주세요.');

  ht_fixReceiptMail_(lines);
  SpreadsheetApp.flush();
  setup();
  ht_log_(lines, '· setup 완료 (신청목록 희망촬영시기 열 확인)');
  ht_log_(lines, ht_getConfig_('예약모듈시트ID')
    ? '· 예약모듈시트ID: 선정 시 셀프스튜디오 예약 시트 선정교수 탭에 자동 등록'
    : "ℹ️ 설정 탭에 '예약모듈시트ID'(셀프스튜디오 예약 관리 시트 주소의 /d/ 와 /edit 사이)를 넣으면 선정 교수가 예약 모듈에 자동 등록됩니다. 비워 두면 지금처럼 손으로 복사합니다.");
  ht_log_(lines, '✅ 실제 시트 준비 끝. 다음: 배포 > 새 배포 > 웹 앱(실행: 나 / 액세스: 한양대학교 내 모든 사용자) → /exec 주소를 설정 탭 신청페이지URL에 넣기');
  return lines.join('\n');
}

/* ───────────────────────── 공문 접수분 미리 채우기 ───────────────────────── */

const HT_IMPORT_TAB = '공문가져오기';
const HT_IMPORT_HEAD = ['교수이메일', '데이터(JSON)', '결과'];
const ht_normName_ = function (s) { return String(s || '').replace(/\s+/g, ''); };

/**
 * 공문으로 받은 신청서를 교수님 '내 신청서'의 (미제출) 임시저장으로 만듭니다. 교수님 본인이 열어 동의·제출합니다.
 * 1) 처음 실행하면 '공문가져오기' 탭을 만듭니다. 2) A열 교수 이메일, B열 데이터(JSON)를 붙여넣고 다시 실행
 * C열 '결과'가 빈 줄만 처리합니다. 같은 교수·같은 과목이 이번 학기에 이미 있으면 건너뜁니다. 메일은 보내지 않습니다.
 */
function importPaperApps() {
  const lines = [];
  const ss = SpreadsheetApp.getActive();
  let tab = ss.getSheetByName(HT_IMPORT_TAB);
  if (!tab) {
    tab = ss.insertSheet(HT_IMPORT_TAB);
    tab.getRange(1, 1, 1, HT_IMPORT_HEAD.length).setValues([HT_IMPORT_HEAD]);
    ht_log_(lines, "· '" + HT_IMPORT_TAB + "' 탭을 만들었습니다. A2에 교수 이메일, B2에 데이터(JSON)를 붙여넣고 다시 실행하세요.");
    return lines.join('\n');
  }
  const th = headers_(tab);
  HT_IMPORT_HEAD.forEach(function (h) { if (!th[h]) throw new Error("'" + HT_IMPORT_TAB + "' 탭 1행에 '" + h + "' 열이 없습니다."); });
  const cfg = getConfig_();
  const sem = String(cfg['모집학기'] || '');
  const domain = String(cfg['허용도메인'] || '').trim().toLowerCase();
  const detail = sh_(SHEET.DETAIL), dh = headers_(detail);
  const existing = [];                                     // 이번 학기 [교수이메일, 과목명]
  if (detail.getLastRow() >= 2) detail.getRange(2, 1, detail.getLastRow() - 1, detail.getLastColumn()).getValues().forEach(function (r) {
    let d = {};
    try { d = JSON.parse(r[dh['데이터(JSON)'] - 1] || '{}'); } catch (e) { d = {}; }
    const b = d.basic || {};
    if (b.semester && String(b.semester) !== sem) return;
    existing.push({ email: appProf_(d, String(r[dh['이메일'] - 1] || '').toLowerCase()), name: ht_normName_(b.nameKo), id: String(r[dh['접수번호'] - 1] || '') });
  });
  let done = 0, skipped = 0, failed = 0;
  for (let row = 2; row <= tab.getLastRow(); row++) {
    const email = String(tab.getRange(row, th['교수이메일']).getValue() || '').trim().toLowerCase();
    const raw = String(tab.getRange(row, th['데이터(JSON)']).getValue() || '').trim();
    const resCell = tab.getRange(row, th['결과']);
    if (!email && !raw) continue;
    if (String(resCell.getValue() || '').trim()) continue;   // 이미 처리한 줄
    const fail = function (msg) { resCell.setValue('❌ ' + msg); failed++; ht_log_(lines, '❌ ' + row + '행: ' + msg); };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { fail('교수 이메일 형식이 아닙니다.'); continue; }
    if (domain && email.split('@')[1] !== domain) { fail('학교 계정(@' + domain + ')이 아닙니다.'); continue; }
    let data;
    try { data = JSON.parse(raw); } catch (e) { fail('데이터(JSON)를 읽을 수 없습니다. 파일 내용을 처음부터 끝까지 그대로 붙여넣어 주세요.'); continue; }
    if (!data || !data.basic || !Array.isArray(data.weeks)) { fail('신청서 데이터 형식이 아닙니다(basic·weeks 없음).'); continue; }
    const name = ht_normName_(data.basic.nameKo);
    const dup = existing.filter(function (x) { return x.email === email && x.name && x.name === name; })[0];
    if (dup) { resCell.setValue('⏭️ 건너뜀: 이미 있음 ' + dup.id); skipped++; ht_log_(lines, '⏭️ ' + row + '행: 이미 있음 ' + dup.id); continue; }
    // 교수님이 직접 해야 하는 것은 비워 둠: 동의(필수·선택), 휴대폰
    data.basic.semester = sem;
    data.basic.phone = '';
    data.consent = { required: false, optional: false, at: '' };
    delete data.proxy; delete data.profEmail;
    data.meta = { imported: '공문 접수분', importedAt: fmt_(new Date()) };
    const json = JSON.stringify(data);
    if (json.length > 49000) { fail('내용이 너무 깁니다(약 5만 자 제한).'); continue; }
    const id = 'TMP-' + Utilities.getUuid().slice(0, 8);
    const out = [];
    out[dh['접수번호'] - 1] = id;
    out[dh['이메일'] - 1] = email;
    out[dh['저장구분'] - 1] = '임시저장';
    out[dh['저장일시'] - 1] = new Date();
    out[dh['마지막단계'] - 1] = 0;
    out[dh['데이터(JSON)'] - 1] = json;
    detail.appendRow(fill_(out, detail.getLastColumn()));
    existing.push({ email: email, name: name, id: id });
    resCell.setValue('✅ 임시저장 ' + id + ' (' + fmt_(new Date()) + ') — 교수님 내 신청서에 (미제출)로 보임');
    done++;
    ht_log_(lines, '✅ ' + row + '행: ' + email + ' · ' + (data.basic.nameKo || '') + ' → ' + id);
  }
  ht_log_(lines, '끝: 만듦 ' + done + ' · 건너뜀 ' + skipped + ' · 실패 ' + failed + (done ? ' → 교수님께 "내 신청서에서 열어 확인·동의·제출" 안내 메일을 보내 주세요.' : ''));
  return lines.join('\n');
}
