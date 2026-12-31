import { fireEvent, render, screen } from '@testing-library/react-native'
import { TanixMap } from './TanixMap'

jest.unmock('react-native')
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'MapCanvas', Path: 'Path' }))

const markers = [
  { id: 'a', title: 'east', latitude: 0, longitude: 179 },
  { id: 'b', title: 'west', latitude: 0, longitude: -179 },
  { id: 'c', title: 'overlapping', latitude: 0, longitude: 179 },
  { id: 'invalid', title: 'invalid', latitude: 91, longitude: 1 },
]

describe('Tanix storage map', () => {
  it('lets the remote select overlapping hosts and zoom across the date line', async () => {
    await render(<TanixMap markers={markers} />)
    const press = async (label: string) => fireEvent.press(screen.getByLabelText(label))
    expect(screen.getByText('Hosts: 3')).toBeTruthy()
    await fireEvent(screen.getByTestId('host-viewport'), 'layout', {
      nativeEvent: { layout: { width: 720, height: 360 } },
    })
    await press('Next host')
    expect(screen.getByText('1/3 · east')).toBeTruthy()
    await press('Zoom in')
    expect(screen.getByLabelText('east')).toHaveStyle({ left: 354 })
    expect(screen.getByLabelText('west')).toHaveStyle({ left: 362 })
    await press('Next host')
    await press('Next host')
    expect(screen.getByText('3/3 · overlapping')).toBeTruthy()
    await press('Pan north')
    expect(screen.getByLabelText('overlapping')).toHaveStyle({ top: 246 })
    await press('Show all hosts')
    expect(screen.getByText('Hosts: 3')).toBeTruthy()
    expect(screen.queryByLabelText('invalid')).toBeNull()
  })

  it('does not offer to select a host before the locations arrive', async () => {
    await render(<TanixMap markers={[]} />)
    expect(screen.queryByLabelText('Next host')).toBeNull()
  })
})
