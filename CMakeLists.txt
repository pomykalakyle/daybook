cmake_minimum_required(VERSION 3.21)
project(daybook LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

find_package(Qt6 6.10 REQUIRED COMPONENTS Core Gui Network Test)

# Everything but main.cpp, shared by the app and the tests, so each source
# compiles once and a new file in src/ needs no line here.
file(GLOB daybook_sources CONFIGURE_DEPENDS src/*.cpp src/*.h)
list(REMOVE_ITEM daybook_sources ${CMAKE_SOURCE_DIR}/src/main.cpp)
add_library(daybook_core STATIC ${daybook_sources})
target_include_directories(daybook_core PUBLIC src)
target_link_libraries(daybook_core PUBLIC
  Qt6::Core Qt6::Gui Qt6::Network)
target_compile_options(daybook_core PUBLIC -Wall -Wextra)

add_executable(daybook src/main.cpp src/resources.qrc)
set_target_properties(daybook PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/bin")
target_link_libraries(daybook PRIVATE daybook_core)

# Both the build tree and installed app keep executable code separate from
# the user's XDG task directory. Publish only after type checking and bundling.
set(web_dir "${CMAKE_BINARY_DIR}/lib/daybook")
set(runtime "${CMAKE_SOURCE_DIR}/node_modules/electron/dist")
file(GLOB web_sources CONFIGURE_DEPENDS src/*.ts src/*.tsx src/*.css tests/*.ts)
set(web_files "${web_dir}/ui.js" "${web_dir}/main.cjs" "${web_dir}/service.cjs" "${web_dir}/preload.cjs"
              "${web_dir}/boot.js" "${web_dir}/index.html")
add_custom_command(OUTPUT ${web_files}
  COMMAND npm run check
  COMMAND npm run bundle -- "${web_dir}"
  DEPENDS ${web_sources} src/index.html bin/bundle.ts tsconfig.json package.json package-lock.json
  WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}"
  VERBATIM)
add_custom_target(daybook_web
  COMMAND npm run runtime
  COMMAND ${CMAKE_COMMAND} -E create_symlink "${runtime}" "${web_dir}/runtime"
  DEPENDS ${web_files}
  WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}"
  VERBATIM)
add_dependencies(daybook daybook_web)

enable_testing()
add_executable(daybook_tests tests/daybook_tests.cpp src/resources.qrc)
target_link_libraries(daybook_tests PRIVATE daybook_core Qt6::Test)
add_test(NAME daybook_tests COMMAND daybook_tests)
set_tests_properties(daybook_tests PROPERTIES ENVIRONMENT QT_QPA_PLATFORM=offscreen)

# `cmake --install build --prefix ~/.local` puts the app in the launcher
# before it is packaged; a package installs the same files under /usr.
include(GNUInstallDirs)
install(TARGETS daybook RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
install(DIRECTORY "${runtime}/" DESTINATION lib/daybook/runtime USE_SOURCE_PERMISSIONS)
install(FILES "${web_dir}/main.cjs" "${web_dir}/service.cjs" "${web_dir}/preload.cjs" "${web_dir}/index.html" "${web_dir}/boot.js"
        DESTINATION lib/daybook)
install(FILES "${web_dir}/ui.js" DESTINATION lib/daybook RENAME ui.new)
install(CODE [[
    set(dir "$ENV{DESTDIR}${CMAKE_INSTALL_PREFIX}/lib/daybook")
    file(RENAME "${dir}/ui.new" "${dir}/ui.js")
]])
install(FILES share/daybook.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications)
install(FILES share/daybook.svg DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps)
install(FILES LICENSE DESTINATION ${CMAKE_INSTALL_DATADIR}/licenses/daybook)
find_package(Python3 REQUIRED COMPONENTS Interpreter)
add_test(NAME task_store COMMAND ${Python3_EXECUTABLE} ${CMAKE_SOURCE_DIR}/tests/store_test.py $<TARGET_FILE:daybook>)
