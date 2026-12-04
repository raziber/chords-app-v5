import React, { useState, useCallback, useMemo } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  Platform,
} from 'react-native';

// --- Helper Components ---

const ChordInput = ({ chord, onUpdate, onRemove }) => (
  <View style={styles.chordInputGroup}>
    <View style={styles.chordInputsRow}>
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Base</Text>
        <TextInput
          style={styles.input}
          placeholder="G"
          placeholderTextColor="#6B7280"
          value={chord.base}
          onChangeText={(text) => onUpdate({ ...chord, base: text })}
        />
      </View>
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Aug.</Text>
        <TextInput
          style={styles.input}
          placeholder="maj7"
          placeholderTextColor="#6B7280"
          value={chord.aug}
          onChangeText={(text) => onUpdate({ ...chord, aug: text })}
        />
      </View>
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Bass</Text>
        <TextInput
          style={styles.input}
          placeholder="B"
          placeholderTextColor="#6B7280"
          value={chord.bass}
          onChangeText={(text) => onUpdate({ ...chord, bass: text })}
        />
      </View>
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Position</Text>
        <TextInput
          style={styles.input}
          placeholder="0.5"
          placeholderTextColor="#6B7280"
          value={chord.pos}
          onChangeText={(text) => onUpdate({ ...chord, pos: text })}
          keyboardType="numeric"
        />
      </View>
    </View>
    <TouchableOpacity onPress={onRemove} style={styles.removeBtn}>
      <Text style={styles.removeBtnText}>&times;</Text>
    </TouchableOpacity>
  </View>
);

// --- Main Visualizer Component ---

const ChordVisualizer = () => {
  const [lyrics, setLyrics] = useState(
    '  Hello world, this is a very long line to test how the wrapping\nbehaves with the new logic.'
  );
  const [chords, setChords] = useState([
    { id: 1, base: 'C', aug: '', bass: '', pos: '0' },
    { id: 2, base: 'G', aug: '', bass: '', pos: '1' },
    { id: 3, base: 'Am', aug: '', bass: '', pos: '8' },
    { id: 4, base: 'F', aug: '', bass: '', pos: '13.5' },
    { id: 5, base: 'Dm', aug: '', bass: '', pos: '35' },
    { id: 6, base: 'G7', aug: '', bass: '', pos: '80' },
    { id: 7, base: 'C', aug: '', bass: '', pos: '85' },
  ]);
  const [showDebug, setShowDebug] = useState(false);
  const [charRects, setCharRects] = useState([]);
  const [containerWidth, setContainerWidth] = useState(0);

  // --- State & Memoization ---

  const handleSetChords = (newChords) => {
    // When chords update, clear old layout to force remeasurement
    setCharRects([]);
    setChords(newChords);
  };

  const handleSetLyrics = (newLyrics) => {
    // When lyrics update, clear old layout to force remeasurement
    setCharRects([]);
    setLyrics(newLyrics);
  };

  const addChordInput = () => {
    const newChord = { id: Date.now(), base: '', aug: '', bass: '', pos: '' };
    handleSetChords([...chords, newChord]);
  };

  const updateChord = (index, updatedChord) => {
    const newChords = [...chords];
    newChords[index] = updatedChord;
    handleSetChords(newChords);
  };

  const removeChord = (index) => {
    handleSetChords(chords.filter((_, i) => i !== index));
  };

  const {
    preLyricsChords,
    inBoundsChords,
    overflowingChords,
    leadingSpacesCount,
    trimmedLyrics,
  } = useMemo(() => {
    const validChords = chords
      .map(c => ({
        ...c,
        text: `${c.base || ''}${c.aug || ''}${c.bass ? '/' + c.bass : ''}`,
        posNum: parseFloat(c.pos),
      }))
      .filter(c => c.base && !isNaN(c.posNum))
      .sort((a, b) => a.posNum - b.posNum);

    const lSpaces = lyrics.search(/\S/);
    const leadingSpacesCount = lSpaces === -1 ? lyrics.length : lSpaces;
    const trimmed = lyrics.trim();
    const effectiveLength = lyrics.trimEnd().length;

    return {
      preLyricsChords: validChords.filter(c => c.posNum < leadingSpacesCount),
      inBoundsChords: validChords.filter(c => c.posNum >= leadingSpacesCount && c.posNum < effectiveLength),
      overflowingChords: validChords.filter(c => c.posNum >= effectiveLength),
      leadingSpacesCount,
      trimmedLyrics: trimmed,
    };
  }, [lyrics, chords]);

  // --- Layout & Rendering Logic ---

  // This is the core logic. It uses the measured character rectangles
  // ('charRects') to calculate the final positions of all chords and dynamic line spacing.
  const visualizationData = useMemo(() => {
    if (charRects.length !== trimmedLyrics.length || !containerWidth) {
      return { lines: [], positionedChords: [], preLyricWidth: 0 };
    }

    // 1. Calculate width of pre-lyrics chords
    let preLyricWidth = 0;
    preLyricsChords.forEach(c => {
      // Approximate width, as we can't measure without rendering.
      // This is a common strategy in RN for dynamic layouts.
      const chordWidth = c.text.length * 9 + 10;
      preLyricWidth += chordWidth + 15;
    });

    // 2. Group characters into lines based on their measured 'y' position
    const linesMap = new Map();
    charRects.forEach((rect, i) => {
      const char = trimmedLyrics[i];
      // Use a tolerance to group characters on the same line
      const lineY = Math.round(rect.y / 10) * 10;
      if (!linesMap.has(lineY)) {
        linesMap.set(lineY, { chars: [], y: rect.y, charStartIndex: i, charEndIndex: i });
      }
      const line = linesMap.get(lineY);
      line.chars.push(char);
      line.charEndIndex = i;
    });

    // 3. Associate chords with their respective lines
    const linesWithChords = new Map();
    linesMap.forEach((line, y) => {
      const lineChords = inBoundsChords.filter(chord => {
        const adjustedPos = chord.posNum - leadingSpacesCount;
        return adjustedPos >= line.charStartIndex && adjustedPos <= line.charEndIndex + 1;
      });
      linesWithChords.set(y, { ...line, chords: lineChords });
    });

    // 4. Calculate dynamic vertical spacing
    const EXTRA_LINE_SPACING = 30;
    let cumulativeOffset = 0;
    const sortedLineKeys = Array.from(linesWithChords.keys()).sort((a, b) => a - b);

    const finalLines = sortedLineKeys.map((y, i) => {
      const line = linesWithChords.get(y);
      const isLastLine = i === sortedLineKeys.length - 1;

      let marginTop = 0;
      // Add space if the *next* line has chords, or if it's the last line with overflow chords
      if (i > 0) {
        const prevLineKey = sortedLineKeys[i - 1];
        const prevLine = linesWithChords.get(prevLineKey);
        if (prevLine.chords.length > 0) {
          cumulativeOffset += EXTRA_LINE_SPACING;
        }
      }

      line.marginTop = cumulativeOffset;
      return line;
    });

    // 5. Calculate absolute positions for all chords
    const positionedChords = [];
    const CHORD_HEIGHT_OFFSET = 28;

    // Pre-lyrics chords
    let currentX = 0;
    preLyricsChords.forEach(c => {
      const chordWidth = c.text.length * 9 + 10; // Approximation
      positionedChords.push({
        ...c,
        left: currentX + chordWidth / 2,
        top: sortedLineKeys.length > 0 ? (linesWithChords.get(sortedLineKeys[0])?.y || 0) - CHORD_HEIGHT_OFFSET : 0,
      });
      currentX += chordWidth + 15;
    });

    // In-bounds chords
    inBoundsChords.forEach(c => {
      const adjustedPos = c.posNum - leadingSpacesCount;
      const isCenterAligned = adjustedPos % 1 === 0.5;
      const charIndex = Math.floor(adjustedPos);

      if (charIndex >= 0 && charIndex < charRects.length) {
        const rect = charRects[charIndex];
        const line = finalLines.find(l => charIndex >= l.charStartIndex && charIndex <= l.charEndIndex);

        let left;
        if (isCenterAligned) {
          left = rect.x + rect.width / 2;
        } else { // Between-alignment
          const prevRect = charRects[charIndex - 1];
          left = prevRect ? prevRect.x + prevRect.width : rect.x;
        }

        positionedChords.push({
          ...c,
          left,
          top: (rect.y + (line?.marginTop || 0)) - CHORD_HEIGHT_OFFSET,
        });
      }
    });

    // Overflowing chords
    if (overflowingChords.length > 0) {
      let lastRect = charRects[charRects.length - 1];
      if (!lastRect) { // Handle case with only pre-lyrics chords
        lastRect = { x: preLyricWidth, y: 0, width: 0, height: 20 };
      }
      const lastLine = finalLines[finalLines.length - 1];

      let currentOverflowX = lastRect.x + lastRect.width + 15;
      let currentOverflowY = lastRect.y + (lastLine?.marginTop || 0);

      overflowingChords.forEach(c => {
        const chordWidth = c.text.length * 9 + 10;
        if (currentOverflowX + chordWidth > containerWidth) {
          currentOverflowX = 10;
          currentOverflowY += 35 + EXTRA_LINE_SPACING;
        }
        positionedChords.push({
          ...c,
          left: currentOverflowX + chordWidth / 2,
          top: currentOverflowY - CHORD_HEIGHT_OFFSET,
        });
        currentOverflowX += chordWidth + 15;
      });
    }

    return { lines: finalLines, positionedChords, preLyricWidth };
  }, [
    charRects,
    trimmedLyrics,
    inBoundsChords,
    preLyricsChords,
    overflowingChords,
    leadingSpacesCount,
    containerWidth,
  ]);

  // --- Measurement Callbacks ---

  const charLayoutHandlers = useMemo(() => {
    // Create an array of memoized callbacks for the onLayout prop
    // This prevents re-renders caused by creating new functions in the render loop
    return trimmedLyrics.split('').map((_, index) => (event) => {
      const { x, y, width, height } = event.nativeEvent.layout;
      setCharRects(prevRects => {
        const newRects = [...prevRects];
        newRects[index] = { x, y, width, height };
        return newRects;
      });
    });
  }, [trimmedLyrics]);

  const onContainerLayout = useCallback((event) => {
    const { width } = event.nativeEvent.layout;
    setContainerWidth(width);
  }, []);

  // --- Render ---

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <View style={styles.mainContainer}>
          <Text style={styles.title}>🎵 Chord Visualizer</Text>

          <View style={styles.inputSection}>
            <Text style={styles.label}>1. Enter Lyrics Line</Text>
            <TextInput
              style={styles.lyricsInput}
              value={lyrics}
              onChangeText={handleSetLyrics}
              placeholder="e.g., Yesterday, all my troubles..."
              placeholderTextColor="#6B7280"
            />
          </View>

          <View style={styles.inputSection}>
            <Text style={styles.label}>2. Add Chords</Text>
            {chords.map((chord, index) => (
              <ChordInput
                key={chord.id}
                chord={chord}
                onUpdate={(updatedChord) => updateChord(index, updatedChord)}
                onRemove={() => removeChord(index)}
              />
            ))}
            <View style={styles.controlsGroup}>
              <View style={styles.debugToggleContainer}>
                <Switch
                  trackColor={{ false: '#4B5563', true: '#3B82F6' }}
                  thumbColor={showDebug ? '#FFFFFF' : '#D1D5DB'}
                  onValueChange={setShowDebug}
                  value={showDebug}
                />
                <Text style={styles.debugLabel}>Show Debug Lines</Text>
              </View>
              <TouchableOpacity onPress={addChordInput} style={styles.addBtn}>
                <Text style={styles.addBtnText}>Add Chord</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.divider} />

          <Text style={styles.vizTitle}>✨ Visualization</Text>
          <View style={styles.visualizingSection} onLayout={onContainerLayout}>
            {/*
              Pass 1: Render characters individually to measure them.
              This view is invisible (opacity: 0) and is only for layout calculation.
            */}
            <View style={styles.measurementContainer} pointerEvents="none">
              <View style={{ marginLeft: visualizationData.preLyricWidth }}>
                <Text style={styles.lyricsText}>
                  {trimmedLyrics.split('').map((char, index) => (
                    <Text key={index} onLayout={charLayoutHandlers[index]}>
                      {char}
                    </Text>
                  ))}
                </Text>
              </View>
            </View>

            {/*
              Pass 2: Render the final, correctly spaced output.
              This view is visible and uses the data calculated from Pass 1.
            */}
            <View style={styles.visualizationContainer}>
              {/* Lyrics, rendered line by line with dynamic spacing */}
              <View style={{ marginLeft: visualizationData.preLyricWidth }}>
                {visualizationData.lines.map((line, index) => (
                  <Text key={index} style={[styles.lyricsText, { marginTop: line.marginTop }]}>
                    {line.chars.join('')}
                  </Text>
                ))}
              </View>

              {/* Chords, rendered absolutely using calculated positions */}
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                {visualizationData.positionedChords.map((chord, index) => (
                  <View
                    key={index}
                    style={[
                      styles.chord,
                      { top: chord.top, left: chord.left },
                    ]}>
                    {showDebug && <View style={styles.debugLine} />}
                    <Text style={styles.chordText}>{chord.text}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

// --- Stylesheet ---

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111827' },
  scrollContainer: {
    padding: Platform.OS === 'web' ? 32 : 16,
    alignItems: 'center',
  },
  mainContainer: {
    width: '100%',
    maxWidth: 800,
    backgroundColor: '#1F2937',
    borderRadius: 12,
    padding: Platform.OS === 'web' ? 32 : 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#F9FAFB',
    borderBottomWidth: 2,
    borderColor: '#3B82F6',
    paddingBottom: 8,
    marginBottom: 24,
  },
  inputSection: {
    marginBottom: 24,
    gap: 16,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: '#9CA3AF',
    marginBottom: -4,
  },
  lyricsInput: {
    padding: 12,
    backgroundColor: '#374151',
    borderWidth: 1,
    borderColor: '#4B5563',
    borderRadius: 8,
    color: '#F3F4F6',
    fontSize: 16,
  },
  chordInputGroup: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: 'rgba(55, 65, 81, 0.5)',
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#4B5563',
  },
  chordInputsRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  inputContainer: {
    flex: 1,
    gap: 4,
  },
  inputLabel: {
    fontSize: 12,
    color: '#9CA3AF',
    fontWeight: '500',
  },
  input: {
    width: '100%',
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: '#4B5563',
    borderWidth: 1,
    borderColor: '#6B7280',
    borderRadius: 6,
    color: '#F3F4F6',
  },
  removeBtn: {
    height: 38,
    width: 38,
    backgroundColor: '#4B5563',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeBtnText: {
    color: '#D1D5DB',
    fontSize: 24,
    fontWeight: 'bold',
    lineHeight: 28,
  },
  controlsGroup: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  debugToggleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  debugLabel: {
    color: '#9CA3AF',
    userSelect: 'none',
  },
  addBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: '#2563EB',
    borderRadius: 8,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
  },
  divider: {
    height: 1,
    backgroundColor: '#374151',
    marginVertical: 16,
  },
  vizTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#F9FAFB',
    marginBottom: 16,
  },
  visualizingSection: {
    marginTop: 16,
    paddingBottom: 16,
    minHeight: 150, // Ensure there's space to render
  },
  measurementContainer: {
    position: 'absolute',
    opacity: 0,
    top: 0,
    left: 0,
    right: 0,
  },
  visualizationContainer: {
    paddingTop: 40,
  },
  lyricsText: {
    color: '#F3F4F6',
    fontSize: 22,
    letterSpacing: 1,
    lineHeight: 34,
    flexWrap: 'wrap',
  },
  chord: {
    position: 'absolute',
    alignItems: 'center',
    // The transform centers the chord on its 'left' coordinate
    transform: [{ translateX: -50 }],
  },
  chordText: {
    color: '#F87171',
    fontWeight: 'bold',
    fontSize: 15,
  },
  debugLine: {
    position: 'absolute',
    width: 1,
    backgroundColor: '#60A5FA',
    // Extends above and below the chord text
    height: '200%',
    top: '-50%',
    zIndex: -1,
  },
});

export default ChordVisualizer;
